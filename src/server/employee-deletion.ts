import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { deletePrivateAssets } from './storage.ts';

export interface EmployeeDeletionImpact {
  employee: {
    id: number;
    nik: string;
    fullName: string;
    email: string;
    uid: string;
    role: 'admin' | 'employee';
  };
  attendanceCount: number;
  leaveCount: number;
  payslipCount: number;
  publishedPayslipCount: number;
  draftPayslipCount: number;
  notificationCount: number;
  /** Pengajuan izin/cuti MILIK KARYAWAN LAIN yang pernah ditinjau orang ini (dipertahankan). */
  reviewedLeaveCount: number;
  /** Berkas foto/lampiran di penyimpanan privat milik karyawan ini. */
  fileCount: number;
}

export interface EmployeeDeletionResult extends EmployeeDeletionImpact {
  filesRemoved: number;
}

export class EmployeeDeletionError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function count(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): number {
  const row = db.prepare(sql).get(...params) as { c: number };
  return row.c;
}

function collectFiles(
  db: DatabaseSync,
  id: number,
): { photos: string[]; attachments: string[] } {
  const att = db
    .prepare(
      `SELECT check_in_photo_path AS a, check_out_photo_path AS b
       FROM attendance_records WHERE employee_id = ?`,
    )
    .all(id) as Array<{ a: string | null; b: string | null }>;
  const leaves = db
    .prepare(
      'SELECT attachment_path AS p FROM leave_requests WHERE employee_id = ? AND attachment_path IS NOT NULL',
    )
    .all(id) as Array<{ p: string }>;
  return {
    photos: att.flatMap((r) => [r.a, r.b]).filter((v): v is string => !!v),
    attachments: leaves.map((l) => l.p),
  };
}

/** Membaca dampak penghapusan tanpa mengubah data apa pun. */
export function getEmployeeDeletionImpact(
  db: DatabaseSync,
  employeeId: number,
): EmployeeDeletionImpact | null {
  const emp = db
    .prepare('SELECT id, nik, full_name, email, uid, role FROM employees WHERE id = ?')
    .get(employeeId) as
    | {
        id: number;
        nik: string;
        full_name: string;
        email: string;
        uid: string;
        role: 'admin' | 'employee';
      }
    | undefined;
  if (!emp) return null;
  const files = collectFiles(db, employeeId);
  return {
    employee: {
      id: emp.id,
      nik: emp.nik,
      fullName: emp.full_name,
      email: emp.email,
      uid: emp.uid,
      role: emp.role,
    },
    attendanceCount: count(
      db,
      'SELECT COUNT(*) AS c FROM attendance_records WHERE employee_id = ?',
      employeeId,
    ),
    leaveCount: count(
      db,
      'SELECT COUNT(*) AS c FROM leave_requests WHERE employee_id = ?',
      employeeId,
    ),
    payslipCount: count(
      db,
      'SELECT COUNT(*) AS c FROM payslips WHERE employee_id = ?',
      employeeId,
    ),
    publishedPayslipCount: count(
      db,
      "SELECT COUNT(*) AS c FROM payslips WHERE employee_id = ? AND status = 'Terbit'",
      employeeId,
    ),
    draftPayslipCount: count(
      db,
      "SELECT COUNT(*) AS c FROM payslips WHERE employee_id = ? AND status <> 'Terbit'",
      employeeId,
    ),
    notificationCount: count(
      db,
      'SELECT COUNT(*) AS c FROM notifications WHERE employee_id = ?',
      employeeId,
    ),
    reviewedLeaveCount: count(
      db,
      'SELECT COUNT(*) AS c FROM leave_requests WHERE reviewed_by = ? AND employee_id <> ?',
      employeeId,
      employeeId,
    ),
    fileCount: new Set([...files.photos, ...files.attachments]).size,
  };
}

/**
 * Menghapus permanen satu karyawan beserta seluruh data turunannya dalam SATU transaksi:
 * absensi, izin/cuti, slip gaji, notifikasi, lalu baris karyawan itu sendiri (yang juga
 * adalah akun login). Jika ada langkah yang gagal, seluruh perubahan di-rollback.
 *
 * Yang sengaja DIPERTAHANKAN:
 *  - pengajuan izin/cuti karyawan lain yang pernah ditinjau orang ini (kolom reviewed_by
 *    dikosongkan agar tidak menjadi referensi yatim, datanya tidak dihapus);
 *  - satu baris jejak audit (employee_deletion_log): NIK, nama, siapa yang menghapus, jumlah data.
 */
export function deleteEmployeePermanently(
  db: DatabaseSync,
  params: {
    employeeId: number;
    actorId: number;
    actorName: string;
    confirmNik: string;
    nowIso: string;
  },
): EmployeeDeletionResult {
  const { employeeId, actorId, actorName, confirmNik, nowIso } = params;
  if (employeeId === actorId) {
    throw new EmployeeDeletionError(400, 'Anda tidak dapat menghapus akun Anda sendiri.');
  }

  let result: EmployeeDeletionResult;
  let photos: string[] = [];
  let attachments: string[] = [];

  db.exec('BEGIN IMMEDIATE');
  try {
    const impact = getEmployeeDeletionImpact(db, employeeId);
    if (!impact) {
      throw new EmployeeDeletionError(404, 'Data karyawan tidak ditemukan.');
    }
    if (confirmNik.trim().toUpperCase() !== impact.employee.nik.toUpperCase()) {
      throw new EmployeeDeletionError(
        400,
        'Konfirmasi NIK tidak cocok. Penghapusan dibatalkan.',
      );
    }
    if (impact.employee.role === 'admin') {
      const admins = count(
        db,
        "SELECT COUNT(*) AS c FROM employees WHERE role = 'admin' AND is_active = 1 AND id <> ?",
        employeeId,
      );
      if (admins < 1) {
        throw new EmployeeDeletionError(
          409,
          'Tidak dapat menghapus satu-satunya akun Admin/HRD yang aktif.',
        );
      }
    }

    const files = collectFiles(db, employeeId);
    photos = files.photos;
    attachments = files.attachments;

    // reviewed_by tidak ber-CASCADE: lepaskan referensi di izin/cuti milik orang lain.
    db.prepare('UPDATE leave_requests SET reviewed_by = NULL WHERE reviewed_by = ?').run(
      employeeId,
    );
    db.prepare('DELETE FROM notifications WHERE employee_id = ?').run(employeeId);
    db.prepare('DELETE FROM payslips WHERE employee_id = ?').run(employeeId);
    db.prepare('DELETE FROM leave_requests WHERE employee_id = ?').run(employeeId);
    db.prepare('DELETE FROM attendance_records WHERE employee_id = ?').run(employeeId);
    const del = db.prepare('DELETE FROM employees WHERE id = ?').run(employeeId);
    if (Number(del.changes) !== 1) {
      throw new EmployeeDeletionError(500, 'Gagal menghapus data karyawan.');
    }

    // Jaminan tidak ada data yatim sebelum commit; kalau ada, rollback.
    const orphans =
      count(db, 'SELECT COUNT(*) AS c FROM attendance_records WHERE employee_id = ?', employeeId) +
      count(db, 'SELECT COUNT(*) AS c FROM leave_requests WHERE employee_id = ? OR reviewed_by = ?', employeeId, employeeId) +
      count(db, 'SELECT COUNT(*) AS c FROM payslips WHERE employee_id = ?', employeeId) +
      count(db, 'SELECT COUNT(*) AS c FROM notifications WHERE employee_id = ?', employeeId);
    if (orphans > 0) {
      throw new EmployeeDeletionError(500, 'Data terkait masih tersisa. Penghapusan dibatalkan.');
    }
    const fkViolations = db.prepare('PRAGMA foreign_key_check').all();
    if (fkViolations.length > 0) {
      throw new EmployeeDeletionError(
        500,
        'Pelanggaran integritas referensi terdeteksi. Penghapusan dibatalkan.',
      );
    }

    db.prepare(
      `INSERT INTO employee_deletion_log (
        deleted_employee_id, deleted_nik, deleted_name, deleted_email, deleted_uid, deleted_by_employee_id, deleted_by_name,
        attendance_count, leave_count, payslip_count, notification_count, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      employeeId,
      impact.employee.nik,
      impact.employee.fullName,
      impact.employee.email.trim().toLowerCase(),
      impact.employee.uid,
      actorId,
      actorName,
      impact.attendanceCount,
      impact.leaveCount,
      impact.payslipCount,
      impact.notificationCount,
      nowIso,
    );

    result = { ...impact, filesRemoved: 0 };
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // transaksi sudah berakhir
    }
    throw err;
  }

  // Setelah commit: hapus berkas privat yang tidak lagi dirujuk baris mana pun
  // (foto seed bersama tidak ikut terhapus).
  const stillUsed = (col: string, table: string, file: string): boolean =>
    count(db, `SELECT COUNT(*) AS c FROM ${table} WHERE ${col} = ?`, file) > 0;
  const orphanPhotos = photos.filter(
    (f) =>
      !stillUsed('check_in_photo_path', 'attendance_records', f) &&
      !stillUsed('check_out_photo_path', 'attendance_records', f),
  );
  const orphanAttachments = attachments.filter(
    (f) => !stillUsed('attachment_path', 'leave_requests', f),
  );
  result.filesRemoved =
    deletePrivateAssets('photo', orphanPhotos) +
    deletePrivateAssets('attachment', orphanAttachments);
  return result;
}
