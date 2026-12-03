import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  deleteEmployeePermanently,
  EmployeeDeletionError,
} from './employee-deletion.ts';
import {
  DELETED_IDENTITY_MESSAGE,
  isDeletedIdentity,
  OWNER_RECOVERY_EMAIL,
  resolveGoogleSignIn,
} from './google-identity.ts';

const NOW = '2026-12-01T00:00:00.000Z';

function makeDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(fs.readFileSync(path.resolve(process.cwd(), 'db', 'schema.sql'), 'utf8'));
  return db;
}

function addEmployee(
  db: DatabaseSync,
  e: { uid: string; nik: string; email: string; role?: 'admin' | 'employee'; active?: number },
): number {
  const r = db
    .prepare(
      `INSERT INTO employees (uid, nik, full_name, email, password_hash, role, division, position, is_active, created_at)
       VALUES (?, ?, ?, ?, 'x', ?, 'Umum', 'Staf', ?, ?)`,
    )
    .run(e.uid, e.nik, `Nama ${e.nik}`, e.email, e.role ?? 'employee', e.active ?? 1, NOW);
  return Number(r.lastInsertRowid);
}

function addData(db: DatabaseSync, employeeId: number, reviewerId?: number): void {
  db.prepare(
    `INSERT INTO attendance_records (employee_id, work_date, status, created_at) VALUES (?, '2026-11-20', 'Hadir', ?)`,
  ).run(employeeId, NOW);
  db.prepare(
    `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, reason, reviewed_by, created_at)
     VALUES (?, 'Cuti', '2026-11-21', '2026-11-22', 'x', ?, ?)`,
  ).run(employeeId, reviewerId ?? null, NOW);
  db.prepare(
    `INSERT INTO payslips (employee_id, slip_number, period, status, created_at) VALUES (?, ?, '2026-10', 'Terbit', ?)`,
  ).run(employeeId, `SLIP-${employeeId}`, NOW);
  db.prepare(
    `INSERT INTO notifications (employee_id, title, message, created_at) VALUES (?, 't', 'm', ?)`,
  ).run(employeeId, NOW);
}

function n(db: DatabaseSync, sql: string, ...p: Array<string | number>): number {
  return (db.prepare(sql).get(...p) as { c: number }).c;
}

function google(db: DatabaseSync, email: string, uid: string) {
  return resolveGoogleSignIn(db, {
    email,
    uid,
    name: 'Orang Google',
    randomPasswordHash: 'hash',
    defaultWorkingDays: 22,
    payrollMode: 'monthly',
    nowIso: NOW,
  });
}

function del(db: DatabaseSync, employeeId: number, actorId: number, confirmNik: string) {
  return deleteEmployeePermanently(db, {
    employeeId,
    actorId,
    actorName: 'Admin',
    confirmNik,
    nowIso: NOW,
  });
}

test('deleting an employee writes a tombstone with email and uid', () => {
  const db = makeDb();
  const admin = addEmployee(db, { uid: 'adm', nik: 'ADM-1', email: 'a@x.id', role: 'admin' });
  const emp = addEmployee(db, { uid: 'google-uid-1', nik: 'EMP-1', email: 'Former@Gmail.com' });
  del(db, emp, admin, 'emp-1');
  const log = db.prepare('SELECT * FROM employee_deletion_log').get() as Record<string, unknown>;
  assert.equal(log.deleted_email, 'former@gmail.com');
  assert.equal(log.deleted_uid, 'google-uid-1');
  assert.equal(log.deleted_nik, 'EMP-1');
});

test('Google sign-in does not silently re-create a deleted employee (email, any casing)', () => {
  const db = makeDb();
  const admin = addEmployee(db, { uid: 'adm', nik: 'ADM-1', email: 'a@x.id', role: 'admin' });
  const emp = addEmployee(db, { uid: 'google-uid-1', nik: 'EMP-1', email: 'former@gmail.com' });
  del(db, emp, admin, 'EMP-1');

  for (const email of ['former@gmail.com', 'FORMER@Gmail.com']) {
    const res = google(db, email, 'google-uid-1');
    assert.equal(res.kind, 'blocked');
    if (res.kind === 'blocked') assert.equal(res.message, DELETED_IDENTITY_MESSAGE);
  }
  assert.equal(n(db, "SELECT COUNT(*) AS c FROM employees WHERE LOWER(email) = 'former@gmail.com'"), 0);
});

test('Google sign-in is also blocked by Firebase uid when the email differs', () => {
  const db = makeDb();
  const admin = addEmployee(db, { uid: 'adm', nik: 'ADM-1', email: 'a@x.id', role: 'admin' });
  const emp = addEmployee(db, { uid: 'google-uid-9', nik: 'EMP-9', email: 'old@gmail.com' });
  del(db, emp, admin, 'EMP-9');
  assert.equal(google(db, 'brandnew@gmail.com', 'google-uid-9').kind, 'blocked');
  assert.equal(isDeletedIdentity(db, { email: 'brandnew@gmail.com', uid: 'other' }), false);
});

test('legitimate new hire is still auto-created on first Google sign-in', () => {
  const db = makeDb();
  const admin = addEmployee(db, { uid: 'adm', nik: 'ADM-1', email: 'a@x.id', role: 'admin' });
  const emp = addEmployee(db, { uid: 'u1', nik: 'EMP-1', email: 'former@gmail.com' });
  del(db, emp, admin, 'EMP-1');

  const res = google(db, 'newhire@gmail.com', 'google-uid-new');
  assert.equal(res.kind, 'created');
  if (res.kind === 'created') {
    assert.equal(res.row.email, 'newhire@gmail.com');
    assert.equal(res.row.role, 'employee');
    assert.equal(res.row.is_active, 1);
  }
  assert.equal(google(db, 'newhire@gmail.com', 'google-uid-new').kind, 'existing');
});

test('new SaaS workspaces require HRD-created accounts for Google sign-in', () => {
  const db = makeDb();
  const result = resolveGoogleSignIn(db, {
    email: 'new.person@gmail.com',
    uid: 'new-google-uid',
    name: 'New Person',
    randomPasswordHash: 'hash',
    defaultWorkingDays: 22,
    payrollMode: 'monthly',
    nowIso: NOW,
    allowAutoProvision: false,
    allowOwnerRecovery: false,
  });
  assert.equal(result.kind, 'blocked');
  if (result.kind === 'blocked') {
    assert.match(result.message, /belum terdaftar/);
  }
  assert.equal(n(db, 'SELECT COUNT(*) AS c FROM employees'), 0);
});

test('platform recovery identity cannot auto-create an admin in a tenant workspace', () => {
  const db = makeDb();
  const result = resolveGoogleSignIn(db, {
    email: OWNER_RECOVERY_EMAIL,
    uid: 'platform-owner-uid',
    name: 'Platform Owner',
    randomPasswordHash: 'hash',
    defaultWorkingDays: 22,
    payrollMode: 'monthly',
    nowIso: NOW,
    allowAutoProvision: false,
    allowOwnerRecovery: false,
  });
  assert.equal(result.kind, 'blocked');
  assert.equal(n(db, "SELECT COUNT(*) AS c FROM employees WHERE role = 'admin'"), 0);
});

test('existing active employee signs in normally', () => {
  const db = makeDb();
  addEmployee(db, { uid: 'u2', nik: 'EMP-2', email: 'staff@gmail.com' });
  const res = google(db, 'Staff@Gmail.com', 'whatever');
  assert.equal(res.kind, 'existing');
  assert.equal(n(db, 'SELECT COUNT(*) AS c FROM employees'), 1);
});

test('admin can deliberately re-add a deleted person; Google sign-in then works', () => {
  const db = makeDb();
  const admin = addEmployee(db, { uid: 'adm', nik: 'ADM-1', email: 'a@x.id', role: 'admin' });
  const emp = addEmployee(db, { uid: 'google-uid-1', nik: 'EMP-1', email: 'former@gmail.com' });
  del(db, emp, admin, 'EMP-1');
  assert.equal(google(db, 'former@gmail.com', 'google-uid-1').kind, 'blocked');

  // Alur admin yang sudah ada: Tambah Karyawan (POST /api/employees) membuat baris aktif baru.
  addEmployee(db, { uid: 'emp-1b', nik: 'EMP-1', email: 'former@gmail.com' });
  const res = google(db, 'former@gmail.com', 'google-uid-1');
  assert.equal(res.kind, 'existing');
  if (res.kind === 'existing') assert.equal(res.row.nik, 'EMP-1');
});

test('owner recovery email is never blocked by a tombstone', () => {
  const db = makeDb();
  const admin = addEmployee(db, { uid: 'adm', nik: 'ADM-1', email: 'a@x.id', role: 'admin' });
  const other = addEmployee(db, { uid: 'adm2', nik: 'ADM-2', email: OWNER_RECOVERY_EMAIL, role: 'admin' });
  del(db, other, admin, 'ADM-2');
  // masih ada admin aktif: masuk sebagai admin tersebut (perilaku lama)
  assert.equal(google(db, OWNER_RECOVERY_EMAIL, 'owner-uid').kind, 'existing');
});

test('deactivated (not deleted) employee is not re-created by Google sign-in', () => {
  const db = makeDb();
  addEmployee(db, { uid: 'u3', nik: 'EMP-3', email: 'off@gmail.com', active: 0 });
  assert.throws(() => google(db, 'off@gmail.com', 'u3x')); // UNIQUE email: tidak ada akun ganda
  assert.equal(n(db, 'SELECT COUNT(*) AS c FROM employees'), 1);
});

test('deletion removes only that employee data and leaves nothing orphaned', () => {
  const db = makeDb();
  const admin = addEmployee(db, { uid: 'adm', nik: 'ADM-1', email: 'a@x.id', role: 'admin' });
  const gone = addEmployee(db, { uid: 'u1', nik: 'EMP-1', email: 'gone@x.id' });
  const stay = addEmployee(db, { uid: 'u2', nik: 'EMP-2', email: 'stay@x.id' });
  addData(db, gone, admin);
  addData(db, stay, gone); // izin karyawan lain yang pernah ditinjau 'gone'

  const res = del(db, gone, admin, 'EMP-1');
  assert.equal(res.attendanceCount, 1);
  assert.equal(res.payslipCount, 1);
  assert.equal(res.reviewedLeaveCount, 1);

  for (const t of ['attendance_records', 'leave_requests', 'payslips', 'notifications']) {
    assert.equal(n(db, `SELECT COUNT(*) AS c FROM ${t} WHERE employee_id = ?`, gone), 0, t);
    assert.equal(n(db, `SELECT COUNT(*) AS c FROM ${t} WHERE employee_id = ?`, stay), 1, t);
  }
  const kept = db.prepare('SELECT reviewed_by FROM leave_requests WHERE employee_id = ?').get(stay) as {
    reviewed_by: number | null;
  };
  assert.equal(kept.reviewed_by, null);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
});

test('wrong NIK, self-delete, last admin and unknown id change nothing', () => {
  const db = makeDb();
  const admin = addEmployee(db, { uid: 'adm', nik: 'ADM-1', email: 'a@x.id', role: 'admin' });
  const emp = addEmployee(db, { uid: 'u1', nik: 'EMP-1', email: 'e@x.id' });
  addData(db, emp);

  const code = (fn: () => unknown): number => {
    try {
      fn();
    } catch (e) {
      if (e instanceof EmployeeDeletionError) return e.status;
      throw e;
    }
    return 0;
  };
  assert.equal(code(() => del(db, emp, admin, 'WRONG')), 400);
  assert.equal(code(() => del(db, admin, admin, 'ADM-1')), 400);
  assert.equal(code(() => del(db, 999, admin, 'X')), 404);
  const other = addEmployee(db, { uid: 'adm2', nik: 'ADM-2', email: 'b@x.id', role: 'admin' });
  db.prepare('UPDATE employees SET is_active = 0 WHERE id = ?').run(other);
  assert.equal(code(() => del(db, other, admin, 'ADM-2')), 0); // inactive admin may go; admin remains
  const lone = addEmployee(db, { uid: 'adm3', nik: 'ADM-3', email: 'c@x.id', role: 'admin' });
  db.prepare('UPDATE employees SET is_active = 0 WHERE id = ?').run(admin);
  assert.equal(code(() => del(db, lone, emp, 'ADM-3')), 409);

  assert.equal(n(db, 'SELECT COUNT(*) AS c FROM attendance_records WHERE employee_id = ?', emp), 1);
  assert.equal(n(db, 'SELECT COUNT(*) AS c FROM employee_deletion_log WHERE deleted_nik = ?', 'EMP-1'), 0);
});
