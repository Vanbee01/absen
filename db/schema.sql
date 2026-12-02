-- ============================================================================
-- NusaKerja: Skema Database Manajemen Absensi & Penggajian Karyawan
-- Kompatibel dengan SQLite (node:sqlite) & mudah dimigrasi ke PostgreSQL
-- ============================================================================
-- ERD Ringkas:
--   employees (1) ──< (N) attendance_records
--   employees (1) ──< (N) leave_requests
--   employees (1) ──< (N) payslips
--   employees (1) ──< (N) notifications
--   employee_deletion_log [jejak audit penghapusan karyawan, tanpa FK]
--   company_settings (1) [konfigurasi global kantor, geofence, jam kerja, komponen]
--   holidays (N) [daftar hari libur nasional / perusahaan]
-- ============================================================================

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL UNIQUE,
  nik TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'employee')),
  division TEXT NOT NULL,
  position TEXT NOT NULL,
  shift_name TEXT NOT NULL DEFAULT 'Reguler Pagi',
  shift_start TEXT NOT NULL DEFAULT '08:00',
  shift_end TEXT NOT NULL DEFAULT '17:00',
  required_photo_mode TEXT NOT NULL DEFAULT 'selfie' CHECK (required_photo_mode IN ('selfie', 'location', 'any')),
  salary_type TEXT NOT NULL DEFAULT 'monthly' CHECK (salary_type IN ('monthly', 'daily')),
  base_salary INTEGER NOT NULL DEFAULT 5000000,
  daily_salary INTEGER NOT NULL DEFAULT 227273,
  allowance_transport INTEGER NOT NULL DEFAULT 500000,
  allowance_meal INTEGER NOT NULL DEFAULT 600000,
  allowance_position INTEGER NOT NULL DEFAULT 0,
  consent_accepted_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_date TEXT NOT NULL,
  check_in_at TEXT,
  check_out_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('Hadir', 'Terlambat', 'Izin', 'Sakit', 'Cuti', 'Alpha')),
  verification_status TEXT NOT NULL DEFAULT 'Menunggu' CHECK (verification_status IN ('Menunggu', 'Disetujui', 'Ditolak')),
  verification_note TEXT,
  photo_mode TEXT CHECK (photo_mode IN ('selfie', 'location')),
  check_in_photo_path TEXT,
  check_out_photo_path TEXT,
  check_in_lat REAL,
  check_in_lng REAL,
  check_in_distance_m REAL,
  check_out_lat REAL,
  check_out_lng REAL,
  check_out_distance_m REAL,
  device_info TEXT,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(employee_id, work_date)
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('Izin', 'Sakit', 'Cuti')),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  attachment_path TEXT,
  attachment_name TEXT,
  status TEXT NOT NULL DEFAULT 'Menunggu' CHECK (status IN ('Menunggu', 'Disetujui', 'Ditolak')),
  reviewed_by INTEGER REFERENCES employees(id),
  review_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payslips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  slip_number TEXT NOT NULL UNIQUE,
  period TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Terbit')),
  salary_type TEXT NOT NULL DEFAULT 'monthly' CHECK (salary_type IN ('monthly', 'daily')),
  daily_salary INTEGER NOT NULL DEFAULT 0,
  pph21_applied INTEGER NOT NULL DEFAULT 1,
  working_days INTEGER NOT NULL DEFAULT 22,
  present_days INTEGER NOT NULL DEFAULT 0,
  late_days INTEGER NOT NULL DEFAULT 0,
  late_minutes INTEGER NOT NULL DEFAULT 0,
  alpha_days INTEGER NOT NULL DEFAULT 0,
  overtime_hours REAL NOT NULL DEFAULT 0,
  base_salary INTEGER NOT NULL DEFAULT 0,
  allowance_transport INTEGER NOT NULL DEFAULT 0,
  allowance_meal INTEGER NOT NULL DEFAULT 0,
  allowance_position INTEGER NOT NULL DEFAULT 0,
  overtime_pay INTEGER NOT NULL DEFAULT 0,
  bonus INTEGER NOT NULL DEFAULT 0,
  deduction_late INTEGER NOT NULL DEFAULT 0,
  deduction_alpha INTEGER NOT NULL DEFAULT 0,
  deduction_bpjs_kes INTEGER NOT NULL DEFAULT 0,
  deduction_bpjs_tk INTEGER NOT NULL DEFAULT 0,
  deduction_pph21 INTEGER NOT NULL DEFAULT 0,
  deduction_kasbon INTEGER NOT NULL DEFAULT 0,
  total_earnings INTEGER NOT NULL DEFAULT 0,
  total_deductions INTEGER NOT NULL DEFAULT 0,
  net_salary INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(employee_id, period)
);

CREATE TABLE IF NOT EXISTS company_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  company_name TEXT NOT NULL DEFAULT 'PT Nusantara Kerja Mandiri',
  company_address TEXT NOT NULL DEFAULT 'Jl. Jend. Sudirman Kav. 52-53, Jakarta Selatan',
  work_start TEXT NOT NULL DEFAULT '08:00',
  work_end TEXT NOT NULL DEFAULT '17:00',
  late_tolerance_minutes INTEGER NOT NULL DEFAULT 15,
  office_lat REAL NOT NULL DEFAULT -6.2241,
  office_lng REAL NOT NULL DEFAULT 106.8095,
  geofence_radius_m INTEGER NOT NULL DEFAULT 250,
  division_photo_modes TEXT NOT NULL DEFAULT '{}',
  payroll_mode TEXT NOT NULL DEFAULT 'monthly' CHECK (payroll_mode IN ('monthly', 'daily')),
  default_working_days INTEGER NOT NULL DEFAULT 22,
  pph21_enabled INTEGER NOT NULL DEFAULT 1,
  bpjs_enabled INTEGER NOT NULL DEFAULT 1,
  overtime_multiplier REAL NOT NULL DEFAULT 1.5,
  late_deduction_per_minute INTEGER NOT NULL DEFAULT 1500,
  bpjs_kes_rate REAL NOT NULL DEFAULT 0.01,
  bpjs_tk_rate REAL NOT NULL DEFAULT 0.02,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS holidays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  holiday_date TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL
);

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

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- Jejak audit + tombstone penghapusan karyawan. deleted_email/deleted_uid dipakai untuk mencegah
-- Google Sign-In membuat ulang akun yang sudah dihapus secara otomatis. Sengaja TANPA foreign key ke employees agar tetap
-- ada setelah karyawan dihapus. Hanya menyimpan NIK, nama, dan jumlah data yang dihapus.
CREATE TABLE IF NOT EXISTS employee_deletion_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deleted_employee_id INTEGER NOT NULL,
  deleted_nik TEXT NOT NULL,
  deleted_name TEXT NOT NULL,
  deleted_email TEXT,
  deleted_uid TEXT,
  deleted_by_employee_id INTEGER NOT NULL,
  deleted_by_name TEXT NOT NULL,
  attendance_count INTEGER NOT NULL DEFAULT 0,
  leave_count INTEGER NOT NULL DEFAULT 0,
  payslip_count INTEGER NOT NULL DEFAULT 0,
  notification_count INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT NOT NULL
);
