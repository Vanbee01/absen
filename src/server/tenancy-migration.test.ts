import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ensureMultiTenantFoundation } from './tenancy-migration.ts';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenant-migration-'));
const dbPath = path.join(tempDir, 'migration-test.db');

function createLegacyDatabase(): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE employees (
      id INTEGER PRIMARY KEY,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE attendance_records (id INTEGER PRIMARY KEY, work_date TEXT);
    CREATE TABLE leave_requests (id INTEGER PRIMARY KEY, start_date TEXT, end_date TEXT);
    CREATE TABLE payslips (id INTEGER PRIMARY KEY, period TEXT);
    CREATE TABLE company_settings (id INTEGER PRIMARY KEY CHECK (id = 1), company_name TEXT);
    CREATE TABLE holidays (id INTEGER PRIMARY KEY, holiday_date TEXT);
    CREATE TABLE employee_shift_schedules (id INTEGER PRIMARY KEY, work_date TEXT);
    CREATE TABLE notifications (id INTEGER PRIMARY KEY, employee_id INTEGER, created_at TEXT);
    CREATE TABLE employee_deletion_log (id INTEGER PRIMARY KEY);
    CREATE TABLE record_deletion_audit (id INTEGER PRIMARY KEY);
    INSERT INTO employees (id, role, created_at)
      VALUES (7, 'admin', '2026-01-01T00:00:00.000Z'),
             (8, 'employee', '2026-01-02T00:00:00.000Z'),
             (9, 'admin', '2026-01-03T00:00:00.000Z');
    INSERT INTO company_settings (id, company_name) VALUES (1, 'Tangcity Mall');
    INSERT INTO attendance_records (id, work_date) VALUES (91, '2026-01-01');
  `);
  return db;
}

after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('assigns all legacy records to Tangcity Mall and preserves primary keys', () => {
  const db = createLegacyDatabase();
  try {
    ensureMultiTenantFoundation(db, '2026-12-03T00:00:00.000Z');

    const company = db.prepare('SELECT id, name, slug FROM companies WHERE id = 1').get() as
      | { id: number; name: string; slug: string }
      | undefined;
    assert.deepEqual(company, { id: 1, name: 'Tangcity Mall', slug: 'tangcity-mall' });

    const attendance = db.prepare(
      'SELECT id, company_id FROM attendance_records WHERE id = 91',
    ).get() as { id: number; company_id: number };
    assert.deepEqual(attendance, { id: 91, company_id: 1 });

    const memberships = db.prepare(
      'SELECT employee_id, role FROM company_memberships ORDER BY employee_id',
    ).all() as Array<{ employee_id: number; role: string }>;
    assert.deepEqual(memberships, [
      { employee_id: 7, role: 'owner' },
      { employee_id: 8, role: 'employee' },
      { employee_id: 9, role: 'hrd' },
    ]);
  } finally {
    db.close();
  }
});

test('is safe to run repeatedly without duplicating companies or memberships', () => {
  const db = createLegacyDatabase();
  try {
    ensureMultiTenantFoundation(db, '2026-12-03T00:00:00.000Z');
    ensureMultiTenantFoundation(db, '2026-12-04T00:00:00.000Z');

    assert.equal(
      (db.prepare('SELECT COUNT(*) AS count FROM companies').get() as { count: number }).count,
      1,
    );
    assert.equal(
      (db.prepare('SELECT COUNT(*) AS count FROM company_memberships').get() as { count: number }).count,
      3,
    );
  } finally {
    db.close();
  }
});
