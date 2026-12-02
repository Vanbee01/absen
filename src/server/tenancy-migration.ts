import type { DatabaseSync } from 'node:sqlite';

/**
 * Adds the first, backwards-compatible tenant boundary to the legacy database.
 *
 * This migration deliberately does not enable public registration or change
 * request authorization. Those must only ship after every API, report, export,
 * and private-asset query has been scoped to the authenticated company.
 *
 * Existing Tangcity Mall rows keep their primary keys and are assigned to
 * company_id = 1. Re-running this function is safe.
 */
export function ensureMultiTenantFoundation(
  db: DatabaseSync,
  nowIso: string,
): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS companies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'active'
          CHECK (status IN ('active', 'suspended', 'pending')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS company_memberships (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        role TEXT NOT NULL
          CHECK (role IN ('owner', 'hrd', 'supervisor', 'employee')),
        status TEXT NOT NULL DEFAULT 'active'
          CHECK (status IN ('active', 'invited', 'suspended')),
        created_at TEXT NOT NULL,
        UNIQUE (company_id, employee_id)
      );
    `);

    const settings = db.prepare(
      'SELECT company_name FROM company_settings WHERE id = 1',
    ).get() as { company_name?: string } | undefined;
    const legacyName = String(settings?.company_name || 'Tangcity Mall');

    db.prepare(`
      INSERT OR IGNORE INTO companies
        (id, name, slug, status, created_at, updated_at)
      VALUES (1, ?, 'tangcity-mall', 'active', ?, ?)
    `).run(legacyName, nowIso, nowIso);

    // Existing tables receive a default tenant id so old records remain in
    // Tangcity Mall without changing their IDs or any existing relationships.
    const tenantTables = [
      'employees',
      'attendance_records',
      'leave_requests',
      'payslips',
      'company_settings',
      'holidays',
      'employee_shift_schedules',
      'notifications',
      'employee_deletion_log',
      'record_deletion_audit',
    ] as const;

    for (const tableName of tenantTables) {
      const columns = db.prepare(`PRAGMA table_info(${tableName})`).all() as
        Array<{ name: string }>;
      if (columns.length === 0) {
        throw new Error(`Multi-tenant migration: required table "${tableName}" is missing.`);
      }
      if (!columns.some((column) => column.name === 'company_id')) {
        db.exec(
          `ALTER TABLE ${tableName} ADD COLUMN company_id INTEGER NOT NULL DEFAULT 1`,
        );
      }
      db.prepare(`UPDATE ${tableName} SET company_id = 1 WHERE company_id IS NULL`).run();
    }

    // Preserve the existing admin account as the owner of the legacy workspace.
    db.exec(`
      INSERT OR IGNORE INTO company_memberships
        (company_id, employee_id, role, status, created_at)
      SELECT 1, id,
        CASE
          WHEN role = 'admin' AND id = (SELECT MIN(id) FROM employees WHERE role = 'admin') THEN 'owner'
          WHEN role = 'admin' THEN 'hrd'
          ELSE 'employee'
        END,
        'active', created_at
      FROM employees
    `);

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_employees_company_id
        ON employees(company_id);
      CREATE INDEX IF NOT EXISTS idx_attendance_company_date
        ON attendance_records(company_id, work_date);
      CREATE INDEX IF NOT EXISTS idx_leave_requests_company
        ON leave_requests(company_id, start_date, end_date);
      CREATE INDEX IF NOT EXISTS idx_payslips_company_period
        ON payslips(company_id, period);
      CREATE INDEX IF NOT EXISTS idx_holidays_company_date
        ON holidays(company_id, holiday_date);
      CREATE INDEX IF NOT EXISTS idx_shift_schedules_company_date
        ON employee_shift_schedules(company_id, work_date);
      CREATE INDEX IF NOT EXISTS idx_notifications_company
        ON notifications(company_id, employee_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_company_memberships_employee
        ON company_memberships(employee_id, status);
    `);

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
