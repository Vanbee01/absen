import type { DatabaseSync } from 'node:sqlite';
import { deriveDailySalary } from '../shared/payroll.ts';

/** Email pemilik sistem: jalur pemulihan akses admin, tidak pernah diblokir oleh tombstone. */
export const OWNER_RECOVERY_EMAIL = 'wdinsapt@gmail.com';

export const DELETED_IDENTITY_MESSAGE =
  'Akun ini telah dihapus oleh Admin/HRD sehingga tidak dapat dibuat ulang lewat Google. Hubungi HRD untuk didaftarkan kembali.';

/**
 * Apakah identitas ini pernah dihapus permanen (ada tombstone di employee_deletion_log)?
 * Dicocokkan lewat email (tanpa membedakan huruf besar/kecil) atau uid Firebase.
 */
export function isDeletedIdentity(
  db: DatabaseSync,
  identity: { email: string; uid?: string },
): boolean {
  const email = identity.email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT 1 AS hit FROM employee_deletion_log
       WHERE (deleted_email IS NOT NULL AND LOWER(deleted_email) = ?)
          OR (? <> '' AND deleted_uid = ?)
       LIMIT 1`,
    )
    .get(email, identity.uid ?? '', identity.uid ?? '') as { hit: number } | undefined;
  return !!row;
}

export type GoogleSignInResolution =
  | { kind: 'existing'; row: Record<string, unknown> }
  | { kind: 'created'; row: Record<string, unknown> }
  | { kind: 'blocked'; message: string };

/**
 * Menentukan akun karyawan untuk Google Sign-In yang SUDAH terverifikasi.
 *  1. Email cocok dengan karyawan aktif: masuk sebagai karyawan itu (termasuk karyawan
 *     yang sengaja didaftarkan ulang admin lewat "Tambah Karyawan").
 *  2. Email pemilik sistem: jalur pemulihan admin (perilaku lama dipertahankan).
 *  3. Identitas pernah dihapus permanen dan belum didaftarkan ulang admin: DIBLOKIR,
 *     tidak dibuat otomatis.
 *  4. Selain itu (orang baru): dibuat otomatis sebagai karyawan baru (perilaku lama).
 */
export function resolveGoogleSignIn(
  db: DatabaseSync,
  input: {
    email: string;
    uid: string;
    name?: string;
    randomPasswordHash: string;
    defaultWorkingDays: number;
    payrollMode: 'monthly' | 'daily';
    nowIso: string;
    nikSuffix?: string;
    allowAutoProvision?: boolean;
    allowOwnerRecovery?: boolean;
  },
): GoogleSignInResolution {
  const email = input.email.trim().toLowerCase();
  const isOwner = input.allowOwnerRecovery !== false && email === OWNER_RECOVERY_EMAIL;

  let row = db
    .prepare('SELECT * FROM employees WHERE LOWER(email) = ? AND is_active = 1 LIMIT 1')
    .get(email) as Record<string, unknown> | undefined;
  if (row) return { kind: 'existing', row };

  if (isOwner) {
    row = db
      .prepare(
        "SELECT * FROM employees WHERE role = 'admin' AND is_active = 1 ORDER BY id ASC LIMIT 1",
      )
      .get() as Record<string, unknown> | undefined;
    if (row) return { kind: 'existing', row };
  } else if (isDeletedIdentity(db, { email, uid: input.uid })) {
    return { kind: 'blocked', message: DELETED_IDENTITY_MESSAGE };
  }

  if (input.allowAutoProvision === false) {
    return {
      kind: 'blocked',
      message: 'Email Google belum terdaftar pada workspace ini. Hubungi HRD perusahaan untuk dibuatkan akun.',
    };
  }

  const nik = `GGL-${input.nikSuffix ?? String(Date.now()).slice(-4)}`;
  db.prepare(
    `INSERT INTO employees (
      uid, nik, full_name, email, password_hash, role, division, position,
      shift_name, shift_start, shift_end, required_photo_mode,
      salary_type, base_salary, daily_salary, allowance_transport, allowance_meal, allowance_position,
      consent_accepted_at, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.uid,
    nik,
    input.name || email.split('@')[0],
    email,
    input.randomPasswordHash,
    isOwner ? 'admin' : 'employee',
    'Umum',
    'Staf',
    'Reguler Pagi',
    '08:00',
    '17:00',
    'selfie',
    input.payrollMode,
    5500000,
    deriveDailySalary(5500000, input.defaultWorkingDays),
    500000,
    500000,
    0,
    null,
    1,
    input.nowIso,
  );
  row = db.prepare('SELECT * FROM employees WHERE LOWER(email) = ? LIMIT 1').get(email) as Record<
    string,
    unknown
  >;
  return { kind: 'created', row };
}
