import fs from 'node:fs';
import { getCompanyContext } from './tenant-context.ts';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';
import { ensureMultiTenantFoundation } from './tenancy-migration.ts';
import { ensureSeedSamplePhoto } from './storage.ts';
import {
  calculatePayslip,
  deriveDailySalary,
  generateSlipNumber,
} from '../shared/payroll.ts';

const DB_DIR = path.resolve(process.env.APP_DATA_DIR || path.resolve(process.cwd(), '.data'));
const DB_PATH = path.resolve(DB_DIR, 'nusakerja.db');
const SCHEMA_PATH = path.resolve(process.cwd(), 'db', 'schema.sql');

let dbInstance: DatabaseSync | null = null;
const companyDbInstances = new Map<number, DatabaseSync>();
const COMPANY_DB_DIR = path.resolve(DB_DIR, 'companies');

export function getJakartaNow(): {
  iso: string;
  date: string;
  hhmm: string;
  period: string;
} {
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  return {
    iso: now.toISOString(),
    date: dateFmt,
    hhmm: timeFmt,
    period: dateFmt.slice(0, 7),
  };
}

function shiftDateDays(ymd: string, deltaDays: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function ensureColumn(
  db: DatabaseSync,
  tableName: string,
  columnName: string,
  columnDefSql: string,
): void {
  const cols = db
    .prepare(`PRAGMA table_info(${tableName})`)
    .all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefSql};`);
  }
}

function ensureSchemaMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS record_deletion_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      record_id INTEGER NOT NULL,
      employee_id INTEGER,
      deleted_by INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  // Tombstone penghapusan karyawan: tabel lama (jika ada) belum punya email/uid.
  ensureColumn(db, 'employee_deletion_log', 'deleted_email', 'TEXT');
  ensureColumn(db, 'employee_deletion_log', 'deleted_uid', 'TEXT');
  db.exec(`
    CREATE TABLE IF NOT EXISTS employee_shift_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      shift_name TEXT NOT NULL,
      shift_start TEXT NOT NULL,
      shift_end TEXT NOT NULL,
      is_day_off INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      created_by INTEGER NOT NULL REFERENCES employees(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(employee_id, work_date)
    );
    CREATE INDEX IF NOT EXISTS idx_employee_shift_schedules_date
      ON employee_shift_schedules(work_date, employee_id);
  `);

  ensureColumn(
    db,
    'employees',
    'salary_type',
    "TEXT NOT NULL DEFAULT 'monthly'",
  );
  ensureColumn(db, 'employees', 'daily_salary', 'INTEGER NOT NULL DEFAULT 0');
  db.exec(
    'UPDATE employees SET daily_salary = CAST(ROUND(base_salary / 22.0) AS INTEGER) WHERE daily_salary = 0 AND base_salary > 0;',
  );

  ensureColumn(
    db,
    'company_settings',
    'payroll_mode',
    "TEXT NOT NULL DEFAULT 'monthly'",
  );
  ensureColumn(
    db,
    'company_settings',
    'default_working_days',
    'INTEGER NOT NULL DEFAULT 22',
  );
  ensureColumn(
    db,
    'company_settings',
    'pph21_enabled',
    'INTEGER NOT NULL DEFAULT 1',
  );
  ensureColumn(
    db,
    'company_settings',
    'bpjs_enabled',
    'INTEGER NOT NULL DEFAULT 1',
  );
  ensureColumn(
    db,
    'company_settings',
    'overtime_multiplier',
    'REAL NOT NULL DEFAULT 1.5',
  );

  ensureColumn(
    db,
    'payslips',
    'salary_type',
    "TEXT NOT NULL DEFAULT 'monthly'",
  );
  ensureColumn(db, 'payslips', 'daily_salary', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(
    db,
    'payslips',
    'pph21_applied',
    'INTEGER NOT NULL DEFAULT 1',
  );
  db.exec(
    'UPDATE payslips SET daily_salary = CAST(ROUND(base_salary * 1.0 / MAX(1, working_days)) AS INTEGER) WHERE daily_salary = 0 AND base_salary > 0;',
  );
}

function initializeDatabase(
  dbPath: string,
  companyName: string,
  includeDemoData: boolean,
  isLegacyWorkspace: boolean,
): DatabaseSync {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);
  ensureSchemaMigrations(db);
  seedInitialData(db, companyName, includeDemoData, isLegacyWorkspace);
  ensureMultiTenantFoundation(db, getJakartaNow().iso);
  return db;
}

function getLegacyDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const includeDemoData = process.env.NODE_ENV !== 'production' && !process.env.RAILWAY_ENVIRONMENT;
  dbInstance = initializeDatabase(DB_PATH, 'Tangcity Mall', includeDemoData, true);
  return dbInstance;
}

/** Central registry remains in the original persistent database. */
export function getCompanyRegistryDb(): DatabaseSync {
  return getLegacyDb();
}

/** Create/open an isolated SQLite database for a newly registered company. */
export function createCompanyWorkspaceDatabase(
  companyId: number,
  companyName: string,
  nowIso: string,
): DatabaseSync {
  if (!Number.isSafeInteger(companyId) || companyId < 2) {
    throw new Error('ID workspace perusahaan tidak valid.');
  }
  const existing = companyDbInstances.get(companyId);
  if (existing) return existing;
  const dbPath = path.resolve(COMPANY_DB_DIR, `company-${companyId}.db`);
  if (!dbPath.startsWith(COMPANY_DB_DIR + path.sep)) {
    throw new Error('Lokasi database perusahaan tidak valid.');
  }
  const db = initializeDatabase(dbPath, companyName, false, false);
  // A workspace is initialized empty; registration inserts its first owner.
  companyDbInstances.set(companyId, db);
  return db;
}

function getCompanyWorkspaceDatabase(companyId: number): DatabaseSync {
  const existing = companyDbInstances.get(companyId);
  if (existing) return existing;
  const dbPath = path.resolve(COMPANY_DB_DIR, `company-${companyId}.db`);
  if (!dbPath.startsWith(COMPANY_DB_DIR + path.sep) || !fs.existsSync(dbPath)) {
    throw new Error('Database workspace perusahaan tidak ditemukan.');
  }
  const db = initializeDatabase(dbPath, 'Workspace', false, false);
  companyDbInstances.set(companyId, db);
  return db;
}

/**
 * All existing application queries use getDb(). Request-scoped company context
 * transparently routes them to an isolated database file, so legacy queries
 * cannot accidentally read another company's records.
 */
export function getDb(): DatabaseSync {
  const companyId = getCompanyContext();
  return companyId === 1 ? getLegacyDb() : getCompanyWorkspaceDatabase(companyId);
}

function seedInitialData(
  db: DatabaseSync,
  companyName = 'Tangcity Mall',
  includeDemoData = true,
  isLegacyWorkspace = true,
): void {
  const now = getJakartaNow();
  const settingsCount = db
    .prepare('SELECT COUNT(*) as cnt FROM company_settings')
    .get() as { cnt: number };

  if (settingsCount.cnt === 0) {
    db.prepare(
      `INSERT INTO company_settings (
        id, company_name, company_address, work_start, work_end,
        late_tolerance_minutes, office_lat, office_lng, geofence_radius_m,
        division_photo_modes, payroll_mode, default_working_days, pph21_enabled, bpjs_enabled, overtime_multiplier,
        late_deduction_per_minute, bpjs_kes_rate, bpjs_tk_rate, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      1,
      companyName,
      isLegacyWorkspace ? 'Jl. Jend. Sudirman Kav. 52-53, Jakarta Selatan' : 'Alamat kantor belum diatur',
      '08:00',
      '17:00',
      15,
      isLegacyWorkspace ? -6.2241 : 0,
      isLegacyWorkspace ? 106.8095 : 0,
      250,
      JSON.stringify({
        'Operasional Lapangan': 'location',
        'Pemasaran': 'location',
        'Teknologi Informasi': 'selfie',
        'Keuangan & Admin': 'selfie',
        'HRD & Umum': 'selfie',
      }),
      'monthly',
      22,
      1,
      1,
      1.5,
      1500,
      0.01,
      0.02,
      now.iso,
    );
  }

  db.prepare("UPDATE company_settings SET company_name = ? WHERE company_name = 'PT Nusantara Kerja Mandiri'").run(companyName);

  const holidayCount = db
    .prepare('SELECT COUNT(*) as cnt FROM holidays')
    .get() as { cnt: number };
  if (holidayCount.cnt === 0) {
    const insertHoliday = db.prepare(
      'INSERT OR IGNORE INTO holidays (holiday_date, description) VALUES (?, ?)',
    );
    insertHoliday.run('2026-12-25', 'Hari Raya Natal');
    insertHoliday.run('2027-01-01', 'Tahun Baru Masehi');
  }

  if (!includeDemoData) return;

  const empCount = db
    .prepare('SELECT COUNT(*) as cnt FROM employees')
    .get() as { cnt: number };
  if (empCount.cnt > 0) return;

  const adminHash = hashPassword('AdminNusa2026!');
  const empHash = hashPassword('Karyawan2026!');

  const insertEmp = db.prepare(
    `INSERT INTO employees (
      uid, nik, full_name, email, password_hash, role, division, position,
      shift_name, shift_start, shift_end, required_photo_mode,
      salary_type, base_salary, daily_salary, allowance_transport, allowance_meal, allowance_position,
      consent_accepted_at, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  insertEmp.run(
    'adm-001',
    'ADM-001',
    'Raka Pratama',
    'admin@nusakerja.id',
    adminHash,
    'admin',
    'HRD & Umum',
    'Manajer HRD & Penggajian',
    'Reguler Pagi',
    '08:00',
    '17:00',
    'selfie',
    'monthly',
    12500000,
    deriveDailySalary(12500000, 22),
    750000,
    800000,
    1500000,
    now.iso,
    1,
    now.iso,
  );

  insertEmp.run(
    'emp-101',
    'EMP-101',
    'Budi Santoso',
    'budi.santoso@nusakerja.id',
    empHash,
    'employee',
    'Operasional Lapangan',
    'Koordinator Lapangan',
    'Reguler Pagi',
    '08:00',
    '17:00',
    'location',
    'monthly',
    6200000,
    deriveDailySalary(6200000, 22),
    600000,
    600000,
    300000,
    null,
    1,
    now.iso,
  );

  insertEmp.run(
    'emp-102',
    'EMP-102',
    'Siti Rahmawati',
    'siti.rahma@nusakerja.id',
    empHash,
    'employee',
    'Keuangan & Admin',
    'Staf Akuntansi',
    'Reguler Pagi',
    '08:00',
    '17:00',
    'selfie',
    'monthly',
    7400000,
    deriveDailySalary(7400000, 22),
    500000,
    600000,
    400000,
    now.iso,
    1,
    now.iso,
  );

  insertEmp.run(
    'emp-103',
    'EMP-103',
    'Andi Wijaya',
    'andi.wijaya@nusakerja.id',
    empHash,
    'employee',
    'Teknologi Informasi',
    'Software Engineer',
    'Reguler Pagi',
    '08:00',
    '17:00',
    'selfie',
    'monthly',
    9800000,
    deriveDailySalary(9800000, 22),
    500000,
    600000,
    1000000,
    now.iso,
    1,
    now.iso,
  );

  insertEmp.run(
    'emp-104',
    'EMP-104',
    'Dewi Lestari',
    'dewi.lestari@nusakerja.id',
    empHash,
    'employee',
    'Pemasaran',
    'Account Executive',
    'Shift Siang',
    '09:00',
    '18:00',
    'location',
    'monthly',
    6800000,
    deriveDailySalary(6800000, 22),
    700000,
    600000,
    450000,
    now.iso,
    1,
    now.iso,
  );

  const sampleSelfie = ensureSeedSamplePhoto('seed-selfie.png', [34, 52, 72], [45, 212, 191]);
  const sampleLocation = ensureSeedSamplePhoto('seed-location.png', [28, 46, 58], [56, 189, 248]);

  const employees = db
    .prepare('SELECT id, nik, role FROM employees ORDER BY id ASC')
    .all() as Array<{ id: number; nik: string; role: string }>;
  const empByNik = new Map(employees.map((e) => [e.nik, e.id]));

  const insertAtt = db.prepare(
    `INSERT OR IGNORE INTO attendance_records (
      employee_id, work_date, check_in_at, check_out_at, status,
      verification_status, verification_note, photo_mode,
      check_in_photo_path, check_out_photo_path,
      check_in_lat, check_in_lng, check_in_distance_m,
      check_out_lat, check_out_lng, check_out_distance_m,
      device_info, late_minutes, overtime_minutes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const budiId = empByNik.get('EMP-101')!;
  const sitiId = empByNik.get('EMP-102')!;
  const andiId = empByNik.get('EMP-103')!;
  const dewiId = empByNik.get('EMP-104')!;

  // Seed 10 hari terakhir (kecuali akhir pekan) untuk variasi riwayat dan grafik
  for (let offset = 10; offset >= 1; offset -= 1) {
    const d = shiftDateDays(now.date, -offset);
    const dayOfWeek = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) continue;

    insertAtt.run(
      budiId,
      d,
      `${d}T07:54:00+07:00`,
      `${d}T17:20:00+07:00`,
      offset === 3 ? 'Terlambat' : 'Hadir',
      'Disetujui',
      null,
      'location',
      sampleLocation,
      sampleLocation,
      -6.2242,
      106.8096,
      18,
      -6.2241,
      106.8095,
      12,
      'Android Mobile Chrome 131',
      offset === 3 ? 22 : 0,
      20,
      `${d}T07:54:00+07:00`,
    );

    insertAtt.run(
      sitiId,
      d,
      `${d}T07:58:00+07:00`,
      `${d}T17:05:00+07:00`,
      'Hadir',
      'Disetujui',
      null,
      'selfie',
      sampleSelfie,
      sampleSelfie,
      -6.224,
      106.8094,
      14,
      -6.2241,
      106.8095,
      9,
      'iOS Safari 18',
      0,
      5,
      `${d}T07:58:00+07:00`,
    );

    insertAtt.run(
      andiId,
      d,
      `${d}T08:19:00+07:00`,
      `${d}T18:30:00+07:00`,
      offset % 4 === 0 ? 'Terlambat' : 'Hadir',
      offset === 1 ? 'Menunggu' : 'Disetujui',
      null,
      'selfie',
      sampleSelfie,
      sampleSelfie,
      -6.2243,
      106.8097,
      32,
      -6.2241,
      106.8095,
      11,
      'macOS Chrome 131',
      offset % 4 === 0 ? 19 : 0,
      90,
      `${d}T08:19:00+07:00`,
    );

    insertAtt.run(
      dewiId,
      d,
      `${d}T08:52:00+07:00`,
      `${d}T18:10:00+07:00`,
      offset === 2 ? 'Izin' : 'Hadir',
      'Disetujui',
      null,
      'location',
      sampleLocation,
      sampleLocation,
      -6.2259,
      106.8112,
      274,
      -6.2241,
      106.8095,
      15,
      'Android Mobile Chrome 131',
      0,
      10,
      `${d}T08:52:00+07:00`,
    );
  }

  // Hari ini: Siti Hadir, Andi Terlambat (Menunggu verifikasi), Dewi Cuti, Budi belum absen
  insertAtt.run(
    sitiId,
    now.date,
    `${now.date}T07:52:00+07:00`,
    null,
    'Hadir',
    'Disetujui',
    null,
    'selfie',
    sampleSelfie,
    null,
    -6.2241,
    106.8095,
    11,
    null,
    null,
    null,
    'iOS Safari 18',
    0,
    0,
    `${now.date}T07:52:00+07:00`,
  );

  insertAtt.run(
    andiId,
    now.date,
    `${now.date}T08:27:00+07:00`,
    null,
    'Terlambat',
    'Menunggu',
    'Lokasi terdeteksi sedikit di luar radius kantor utama',
    'selfie',
    sampleSelfie,
    null,
    -6.2266,
    106.812,
    390,
    null,
    null,
    null,
    'Android Mobile Chrome 131',
    27,
    0,
    `${now.date}T08:27:00+07:00`,
  );

  const insertLeave = db.prepare(
    `INSERT INTO leave_requests (
      employee_id, leave_type, start_date, end_date, reason, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  insertLeave.run(
    dewiId,
    'Cuti',
    now.date,
    shiftDateDays(now.date, 1),
    'Keperluan keluarga di luar kota yang sudah dijadwalkan.',
    'Disetujui',
    now.iso,
  );
  insertLeave.run(
    budiId,
    'Izin',
    shiftDateDays(now.date, 3),
    shiftDateDays(now.date, 3),
    'Mengurus perpanjangan dokumen kendaraan operasional.',
    'Menunggu',
    now.iso,
  );
  insertLeave.run(
    sitiId,
    'Sakit',
    shiftDateDays(now.date, -5),
    shiftDateDays(now.date, -5),
    'Demam tinggi, sudah melampirkan surat keterangan dokter.',
    'Disetujui',
    shiftDateDays(now.date, -5) + 'T07:30:00Z',
  );

  // Sample payslips untuk bulan berjalan & bulan lalu
  const prevDate = new Date(`${now.date}T00:00:00Z`);
  prevDate.setUTCMonth(prevDate.getUTCMonth() - 1);
  const prevPeriod = prevDate.toISOString().slice(0, 7);

  const budiCalc = calculatePayslip({
    baseSalary: 6200000,
    allowanceTransport: 600000,
    allowanceMeal: 600000,
    allowancePosition: 300000,
    workingDays: 22,
    presentDays: 21,
    lateMinutes: 22,
    alphaDays: 0,
    overtimeHours: 3.5,
    bonus: 250000,
    kasbon: 0,
  });

  const insertSlip = db.prepare(
    `INSERT INTO payslips (
      employee_id, slip_number, period, status, salary_type, daily_salary, pph21_applied,
      working_days, present_days, late_days, late_minutes, alpha_days, overtime_hours,
      base_salary, allowance_transport, allowance_meal, allowance_position, overtime_pay, bonus,
      deduction_late, deduction_alpha, deduction_bpjs_kes, deduction_bpjs_tk, deduction_pph21, deduction_kasbon,
      total_earnings, total_deductions, net_salary, notes, published_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  insertSlip.run(
    budiId,
    generateSlipNumber('EMP-101', prevPeriod, 1),
    prevPeriod,
    'Terbit',
    'monthly',
    deriveDailySalary(6200000, 22),
    1,
    22,
    21,
    1,
    22,
    0,
    3.5,
    6200000,
    600000,
    600000,
    300000,
    budiCalc.overtimePay,
    budiCalc.bonus,
    budiCalc.deductionLate,
    budiCalc.deductionAlpha,
    budiCalc.deductionBpjsKes,
    budiCalc.deductionBpjsTk,
    budiCalc.deductionPph21,
    budiCalc.deductionKasbon,
    budiCalc.totalEarnings,
    budiCalc.totalDeductions,
    budiCalc.netSalary,
    'Pembayaran gaji periode sebelumnya telah ditransfer ke rekening BCA.',
    now.iso,
    now.iso,
  );

  const sitiCalc = calculatePayslip({
    baseSalary: 7400000,
    allowanceTransport: 500000,
    allowanceMeal: 600000,
    allowancePosition: 400000,
    workingDays: 22,
    presentDays: 22,
    lateMinutes: 0,
    alphaDays: 0,
    overtimeHours: 2,
    bonus: 0,
    kasbon: 150000,
  });

  insertSlip.run(
    sitiId,
    generateSlipNumber('EMP-102', prevPeriod, 2),
    prevPeriod,
    'Draft',
    'monthly',
    deriveDailySalary(7400000, 22),
    1,
    22,
    22,
    0,
    0,
    0,
    2,
    7400000,
    500000,
    600000,
    400000,
    sitiCalc.overtimePay,
    sitiCalc.bonus,
    sitiCalc.deductionLate,
    sitiCalc.deductionAlpha,
    sitiCalc.deductionBpjsKes,
    sitiCalc.deductionBpjsTk,
    sitiCalc.deductionPph21,
    sitiCalc.deductionKasbon,
    sitiCalc.totalEarnings,
    sitiCalc.totalDeductions,
    sitiCalc.netSalary,
    'Menunggu verifikasi final HRD sebelum diterbitkan.',
    null,
    now.iso,
  );

  const insertNotif = db.prepare(
    'INSERT INTO notifications (employee_id, title, message, is_read, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  insertNotif.run(
    budiId,
    `Slip Gaji ${prevPeriod} Terbit`,
    `Slip gaji periode ${prevPeriod} dengan nomor ${generateSlipNumber('EMP-101', prevPeriod, 1)} telah tersedia untuk diunduh.`,
    0,
    now.iso,
  );
  insertNotif.run(
    dewiId,
    'Pengajuan Cuti Disetujui',
    'Pengajuan cuti Anda telah disetujui oleh tim HRD.',
    0,
    now.iso,
  );
}
