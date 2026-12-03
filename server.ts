import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  checkLoginRateLimit,
  hashPassword,
  resetLoginRateLimit,
  signAssetPath,
  signJwt,
  verifyAssetSignature,
  verifyFirebaseIdToken,
  verifyJwt,
  verifyPassword,
} from './src/server/auth.ts';
import { createCompanyWorkspaceDatabase, getCompanyRegistryDb, getDb, getJakartaNow } from './src/server/database.ts';
import { runWithCompanyContext } from './src/server/tenant-context.ts';
import { resolveGoogleSignIn } from './src/server/google-identity.ts';
import {
  deleteEmployeePermanently,
  EmployeeDeletionError,
  getEmployeeDeletionImpact,
} from './src/server/employee-deletion.ts';
import {
  generateAttendanceCsv,
  generateAttendanceExcelHtml,
  generateAttendanceReportPdfBuffer,
  generatePayslipPdfBuffer,
} from './src/server/pdf.ts';
import {
  ensureStorageDirs,
  resolvePrivateAsset,
  saveAttendancePhoto,
  saveLeaveAttachment,
} from './src/server/storage.ts';
import {
  calculateOvertimeMinutes,
  calculatePayslip,
  classifyCheckInStatus,
  deriveDailySalary,
  deriveMonthlySalary,
  evaluateGeofence,
  generateSlipNumber,
} from './src/shared/payroll.ts';
import type {
  AttendanceRecord,
  CompanySettings,
  DashboardSummary,
  EmployeeProfile,
  LeaveRequestRecord,
  NotificationRecord,
  PayslipRecord,
  RequiredPhotoMode,
  SalaryType,
  UserRole,
} from './src/shared/types.ts';

interface AuthContext {
  employeeId: number;
  uid: string;
  email: string;
  role: UserRole;
  companyId: number;
  membershipRole: 'owner' | 'hrd' | 'supervisor' | 'employee';
}

interface AuthedRequest extends express.Request {
  auth?: AuthContext;
}

function mapEmployeeRow(row: Record<string, unknown>): EmployeeProfile {
  const baseSalary = Number(row.base_salary);
  const rawDaily = Number(row.daily_salary || 0);
  return {
    id: Number(row.id),
    uid: String(row.uid),
    nik: String(row.nik),
    fullName: String(row.full_name),
    email: String(row.email),
    role: row.role as UserRole,
    division: String(row.division),
    position: String(row.position),
    shiftName: String(row.shift_name),
    shiftStart: String(row.shift_start),
    shiftEnd: String(row.shift_end),
    requiredPhotoMode: row.required_photo_mode as RequiredPhotoMode,
    salaryType: (row.salary_type === 'daily' ? 'daily' : 'monthly') as SalaryType,
    baseSalary,
    dailySalary: rawDaily > 0 ? rawDaily : deriveDailySalary(baseSalary, 22),
    allowanceTransport: Number(row.allowance_transport),
    allowanceMeal: Number(row.allowance_meal),
    allowancePosition: Number(row.allowance_position),
    consentAcceptedAt: row.consent_accepted_at ? String(row.consent_accepted_at) : null,
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at),
  };
}

function mapSettingsRow(row: Record<string, unknown>): CompanySettings {
  let divisionModes: Record<string, RequiredPhotoMode> = {};
  try {
    divisionModes = JSON.parse(String(row.division_photo_modes || '{}'));
  } catch {
    divisionModes = {};
  }
  return {
    companyName: String(row.company_name),
    companyAddress: String(row.company_address),
    workStart: String(row.work_start),
    workEnd: String(row.work_end),
    lateToleranceMinutes: Number(row.late_tolerance_minutes),
    officeLat: Number(row.office_lat),
    officeLng: Number(row.office_lng),
    geofenceRadiusMeters: Number(row.geofence_radius_m),
    divisionPhotoModes: divisionModes,
    payrollMode: (row.payroll_mode === 'daily' ? 'daily' : 'monthly') as SalaryType,
    defaultWorkingDays: Number(row.default_working_days || 22),
    pph21Enabled: Number(row.pph21_enabled ?? 1) === 1,
    bpjsEnabled: Number(row.bpjs_enabled ?? 1) === 1,
    overtimeMultiplier: Number(row.overtime_multiplier ?? 1.5),
    lateDeductionPerMinute: Number(row.late_deduction_per_minute),
    bpjsKesRate: Number(row.bpjs_kes_rate),
    bpjsTkRate: Number(row.bpjs_tk_rate),
    updatedAt: String(row.updated_at),
  };
}

function mapAttendanceRow(row: Record<string, unknown>): AttendanceRecord {
  const empId = Number(row.employee_id);
  const inPhoto = row.check_in_photo_path ? String(row.check_in_photo_path) : null;
  const outPhoto = row.check_out_photo_path ? String(row.check_out_photo_path) : null;
  return {
    id: Number(row.id),
    employeeId: empId,
    employeeName: row.employee_name ? String(row.employee_name) : undefined,
    employeeNik: row.employee_nik ? String(row.employee_nik) : undefined,
    division: row.division ? String(row.division) : undefined,
    workDate: String(row.work_date),
    checkInAt: row.check_in_at ? String(row.check_in_at) : null,
    checkOutAt: row.check_out_at ? String(row.check_out_at) : null,
    status: row.status as AttendanceRecord['status'],
    verificationStatus: row.verification_status as AttendanceRecord['verificationStatus'],
    verificationNote: row.verification_note ? String(row.verification_note) : null,
    photoMode: row.photo_mode ? (String(row.photo_mode) as AttendanceRecord['photoMode']) : null,
    checkInPhotoUrl: inPhoto ? signAssetPath('photo', inPhoto, empId) : null,
    checkOutPhotoUrl: outPhoto ? signAssetPath('photo', outPhoto, empId) : null,
    checkInLat: row.check_in_lat !== null ? Number(row.check_in_lat) : null,
    checkInLng: row.check_in_lng !== null ? Number(row.check_in_lng) : null,
    checkInDistanceM: row.check_in_distance_m !== null ? Number(row.check_in_distance_m) : null,
    checkOutLat: row.check_out_lat !== null ? Number(row.check_out_lat) : null,
    checkOutLng: row.check_out_lng !== null ? Number(row.check_out_lng) : null,
    checkOutDistanceM: row.check_out_distance_m !== null ? Number(row.check_out_distance_m) : null,
    deviceInfo: row.device_info ? String(row.device_info) : null,
    lateMinutes: Number(row.late_minutes),
    overtimeMinutes: Number(row.overtime_minutes),
    createdAt: String(row.created_at),
  };
}

function mapLeaveRow(row: Record<string, unknown>): LeaveRequestRecord {
  const empId = Number(row.employee_id);
  const attPath = row.attachment_path ? String(row.attachment_path) : null;
  return {
    id: Number(row.id),
    employeeId: empId,
    employeeName: row.employee_name ? String(row.employee_name) : undefined,
    employeeNik: row.employee_nik ? String(row.employee_nik) : undefined,
    division: row.division ? String(row.division) : undefined,
    leaveType: row.leave_type as LeaveRequestRecord['leaveType'],
    startDate: String(row.start_date),
    endDate: String(row.end_date),
    reason: String(row.reason),
    attachmentUrl: attPath ? signAssetPath('attachment', attPath, empId) : null,
    attachmentName: row.attachment_name ? String(row.attachment_name) : null,
    status: row.status as LeaveRequestRecord['status'],
    reviewNote: row.review_note ? String(row.review_note) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapPayslipRow(row: Record<string, unknown>): PayslipRecord {
  const workingDays = Number(row.working_days || 22);
  const baseSalary = Number(row.base_salary);
  const rawDaily = Number(row.daily_salary || 0);
  return {
    id: Number(row.id),
    employeeId: Number(row.employee_id),
    employeeName: row.employee_name ? String(row.employee_name) : undefined,
    employeeNik: row.employee_nik ? String(row.employee_nik) : undefined,
    division: row.division ? String(row.division) : undefined,
    position: row.position ? String(row.position) : undefined,
    slipNumber: String(row.slip_number),
    period: String(row.period),
    status: row.status as PayslipRecord['status'],
    salaryType: (row.salary_type === 'daily' ? 'daily' : 'monthly') as SalaryType,
    dailySalary: rawDaily > 0 ? rawDaily : deriveDailySalary(baseSalary, workingDays),
    pph21Applied: Number(row.pph21_applied ?? 1) === 1,
    workingDays,
    presentDays: Number(row.present_days),
    lateDays: Number(row.late_days),
    lateMinutes: Number(row.late_minutes),
    alphaDays: Number(row.alpha_days),
    overtimeHours: Number(row.overtime_hours),
    baseSalary,
    allowanceTransport: Number(row.allowance_transport),
    allowanceMeal: Number(row.allowance_meal),
    allowancePosition: Number(row.allowance_position),
    overtimePay: Number(row.overtime_pay),
    bonus: Number(row.bonus),
    deductionLate: Number(row.deduction_late),
    deductionAlpha: Number(row.deduction_alpha),
    deductionBpjsKes: Number(row.deduction_bpjs_kes),
    deductionBpjsTk: Number(row.deduction_bpjs_tk),
    deductionPph21: Number(row.deduction_pph21),
    deductionKasbon: Number(row.deduction_kasbon),
    totalEarnings: Number(row.total_earnings),
    totalDeductions: Number(row.total_deductions),
    netSalary: Number(row.net_salary),
    notes: row.notes ? String(row.notes) : null,
    publishedAt: row.published_at ? String(row.published_at) : null,
    createdAt: String(row.created_at),
  };
}

function resolveEffectivePhotoMode(
  emp: EmployeeProfile,
  settings: CompanySettings,
): RequiredPhotoMode {
  if (emp.requiredPhotoMode && emp.requiredPhotoMode !== 'any') {
    return emp.requiredPhotoMode;
  }
  const divMode = settings.divisionPhotoModes[emp.division];
  if (divMode && divMode !== 'any') {
    return divMode;
  }
  return 'any';
}

function getSettingsFromDb(): CompanySettings {
  const db = getDb();
  const row = db.prepare('SELECT * FROM company_settings WHERE id = 1').get() as Record<
    string,
    unknown
  >;
  return mapSettingsRow(row);
}

function getEmployeeById(id: number): EmployeeProfile | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM employees WHERE id = ? AND is_active = 1')
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapEmployeeRow(row) : null;
}

function queryAttendanceWithFilters(filters: {
  employeeId?: number;
  date?: string;
  month?: string;
  division?: string;
  verificationStatus?: string;
  search?: string;
}): AttendanceRecord[] {
  const db = getDb();
  const conditions: string[] = ['1 = 1'];
  const params: Array<string | number> = [];

  if (filters.employeeId !== undefined) {
    conditions.push('a.employee_id = ?');
    params.push(filters.employeeId);
  }
  if (filters.date) {
    conditions.push('a.work_date = ?');
    params.push(filters.date);
  }
  if (filters.month) {
    conditions.push("substr(a.work_date, 1, 7) = ?");
    params.push(filters.month);
  }
  if (filters.division) {
    conditions.push('e.division = ?');
    params.push(filters.division);
  }
  if (filters.verificationStatus) {
    conditions.push('a.verification_status = ?');
    params.push(filters.verificationStatus);
  }
  if (filters.search) {
    conditions.push('(LOWER(e.full_name) LIKE ? OR LOWER(e.nik) LIKE ?)');
    const q = `%${filters.search.toLowerCase()}%`;
    params.push(q, q);
  }

  const sql = `
    SELECT a.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
    FROM attendance_records a
    JOIN employees e ON e.id = a.employee_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY a.work_date DESC, a.created_at DESC
    LIMIT 300
  `;
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  return rows.map(mapAttendanceRow);
}

async function startServer() {
  ensureStorageDirs();
  const dbForAudit = getDb();
  dbForAudit.exec(`
    CREATE TABLE IF NOT EXISTS record_deletion_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      record_id INTEGER NOT NULL,
      employee_id INTEGER,
      deleted_by INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (
      req.path.startsWith('/api/') &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)
    ) {
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      if (origin && host) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host) {
            return res.status(403).json({ error: 'Origin permintaan tidak diizinkan.' });
          }
        } catch {
          return res.status(403).json({ error: 'Header Origin tidak valid.' });
        }
      }
    }
    next();
  });

  const requireAuth: express.RequestHandler = (req: AuthedRequest, res, next) => {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : typeof req.query.token === 'string'
          ? req.query.token
          : '';

    if (!token) {
      return res.status(401).json({ error: 'Sesi autentikasi diperlukan.' });
    }
    const payload = verifyJwt(token);
    if (!payload) {
      return res.status(401).json({ error: 'Token sesi tidak valid atau sudah kedaluwarsa.' });
    }
    const companyId = Number(payload.companyId ?? 1);
    if (!Number.isSafeInteger(companyId) || companyId < 1) {
      return res.status(401).json({ error: 'Workspace pada sesi tidak valid.' });
    }
    const company = getCompanyRegistryDb()
      .prepare("SELECT id FROM companies WHERE id = ? AND status = 'active'")
      .get(companyId) as { id: number } | undefined;
    if (!company) {
      return res.status(403).json({ error: 'Workspace perusahaan tidak aktif.' });
    }
    return runWithCompanyContext(companyId, () => {
      const emp = getEmployeeById(payload.sub);
      if (!emp) {
        return res.status(401).json({ error: 'Akun karyawan tidak ditemukan atau nonaktif.' });
      }
      const membership = getDb().prepare(
        "SELECT role FROM company_memberships WHERE company_id = 1 AND employee_id = ? AND status = 'active'",
      ).get(emp.id) as { role: 'owner' | 'hrd' | 'supervisor' | 'employee' } | undefined;
      if (!membership) {
        return res.status(403).json({ error: 'Akun tidak memiliki keanggotaan aktif pada workspace ini.' });
      }
      req.auth = {
        employeeId: emp.id,
        uid: emp.uid,
        email: emp.email,
        role: emp.role,
        companyId,
        membershipRole: membership.role,
      };
      next();
    });
  };

  const requireAdmin: express.RequestHandler = (req: AuthedRequest, res, next) => {
    if (
      !req.auth ||
      req.auth.role !== 'admin' ||
      !['owner', 'hrd'].includes(req.auth.membershipRole)
    ) {
      return res.status(403).json({ error: 'Akses ditolak. Hanya Owner atau HRD yang diizinkan.' });
    }
    next();
  };


  const requirePlatformSuperAdmin: express.RequestHandler = (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const payload = token ? verifyJwt(token) : null;
    if (!payload || payload.uid !== 'platform-super-admin' || payload.role !== 'admin') {
      return res.status(403).json({ error: 'Akses khusus Super Admin diperlukan.' });
    }
    next();
  };

  // --- PLATFORM SUPER ADMIN ---
  app.post('/api/super-admin/login', (req, res) => {
    const rateKey = `super-admin:${req.ip || 'unknown'}`;
    const rate = checkLoginRateLimit(rateKey);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Coba kembali beberapa menit lagi.' });
    }
    const parsed = z.object({
      email: z.string().trim().email().max(160),
      password: z.string().min(1).max(256),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });

    const configuredEmail = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    const configuredPassword = process.env.SUPER_ADMIN_PASSWORD || '';
    if (!configuredEmail || configuredPassword.length < 12) {
      return res.status(503).json({ error: 'Akun Super Admin belum dikonfigurasi. Atur SUPER_ADMIN_EMAIL dan SUPER_ADMIN_PASSWORD pada Railway.' });
    }
    const suppliedPassword = Buffer.from(parsed.data.password);
    const expectedPassword = Buffer.from(configuredPassword);
    const passwordMatches = suppliedPassword.length === expectedPassword.length &&
      timingSafeEqual(suppliedPassword, expectedPassword);
    if (parsed.data.email.toLowerCase() !== configuredEmail || !passwordMatches) {
      return res.status(401).json({ error: 'Email atau kata sandi Super Admin salah.' });
    }

    resetLoginRateLimit(rateKey);
    const token = signJwt({
      sub: 0,
      uid: 'platform-super-admin',
      email: configuredEmail,
      role: 'admin',
      companyId: 1,
    }, 60 * 60 * 4);
    return res.json({ token, admin: { email: configuredEmail, role: 'super_admin' } });
  });

  app.get('/api/super-admin/overview', requirePlatformSuperAdmin, (_req, res) => {
    const registry = getCompanyRegistryDb();
    const rows = registry.prepare(
      'SELECT id, name, slug, status, created_at, updated_at FROM companies ORDER BY created_at DESC, id DESC',
    ).all() as Array<{ id: number; name: string; slug: string; status: string; created_at: string; updated_at: string }>;

    let totalEmployees = 0;
    let activeEmployees = 0;
    const companies = rows.map((company) => {
      let employeeCount = 0;
      let activeEmployeeCount = 0;
      try {
        const counts = runWithCompanyContext(company.id, () => getDb().prepare(
          'SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active FROM employees',
        ).get()) as { total: number; active: number };
        employeeCount = Number(counts.total || 0);
        activeEmployeeCount = Number(counts.active || 0);
      } catch (error) {
        console.error(`Unable to read company summary for workspace ${company.id}:`, error);
      }
      totalEmployees += employeeCount;
      activeEmployees += activeEmployeeCount;
      return {
        id: company.id,
        name: company.name,
        slug: company.slug,
        status: company.status,
        createdAt: company.created_at,
        updatedAt: company.updated_at,
        employeeCount,
        activeEmployeeCount,
      };
    });

    return res.json({
      stats: {
        totalCompanies: companies.length,
        activeCompanies: companies.filter((c) => c.status === 'active').length,
        suspendedCompanies: companies.filter((c) => c.status === 'suspended').length,
        pendingCompanies: companies.filter((c) => c.status === 'pending').length,
        totalEmployees,
        activeEmployees,
      },
      companies,
    });
  });

  app.patch('/api/super-admin/companies/:id/status', requirePlatformSuperAdmin, (req, res) => {
    const companyId = Number(req.params.id);
    if (!Number.isSafeInteger(companyId) || companyId < 1) {
      return res.status(400).json({ error: 'ID perusahaan tidak valid.' });
    }
    const parsed = z.object({ status: z.enum(['active', 'suspended']) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Status perusahaan tidak valid.' });
    const registry = getCompanyRegistryDb();
    const result = registry.prepare(
      'UPDATE companies SET status = ?, updated_at = ? WHERE id = ?',
    ).run(parsed.data.status, getJakartaNow().iso, companyId);
    if (Number(result.changes) === 0) return res.status(404).json({ error: 'Perusahaan tidak ditemukan.' });
    const company = registry.prepare(
      'SELECT id, name, slug, status, created_at, updated_at FROM companies WHERE id = ?',
    ).get(companyId);
    return res.json({ ok: true, company });
  });

  // --- AUTH ---
  const loginSchema = z.object({
    identifier: z.string().min(2).max(160),
    password: z.string().min(4).max(128),
    companySlug: z.string().min(2).max(100).default('tangcity-mall'),
  });

  app.post('/api/auth/register-company', (req, res) => {
    const registrationKey = `register:${req.ip || 'unknown'}`;
    const registrationRate = checkLoginRateLimit(registrationKey);
    if (!registrationRate.allowed) {
      res.setHeader('Retry-After', String(registrationRate.retryAfterSeconds));
      return res.status(429).json({ error: 'Terlalu banyak pendaftaran. Coba kembali beberapa menit lagi.' });
    }
    const schema = z.object({
      companyName: z.string().trim().min(2).max(120),
      ownerName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(160),
      password: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Lengkapi nama perusahaan, nama pemilik, email valid, dan kata sandi minimal 8 karakter.' });
    }

    const slugBase = parsed.data.companyName
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 70);
    if (slugBase.length < 2) {
      return res.status(400).json({ error: 'Nama perusahaan tidak dapat dijadikan kode workspace.' });
    }

    const registry = getCompanyRegistryDb();
    const now = getJakartaNow();
    let companyId = 0;
    let companySlug = '';
    try {
      let candidate = slugBase;
      let suffix = 1;
      while (registry.prepare('SELECT id FROM companies WHERE slug = ?').get(candidate)) {
        suffix += 1;
        candidate = `${slugBase}-${suffix}`;
      }
      companySlug = candidate;
      const inserted = registry.prepare(
        "INSERT INTO companies (name, slug, status, created_at, updated_at) VALUES (?, ?, 'pending', ?, ?)",
      ).run(parsed.data.companyName, companySlug, now.iso, now.iso);
      companyId = Number(inserted.lastInsertRowid);

      const tenantDb = createCompanyWorkspaceDatabase(companyId, parsed.data.companyName, now.iso);
      const ownerNik = `OWN-${companyId}`;
      const ownerUid = `owner-${companyId}`;
      tenantDb.exec('BEGIN IMMEDIATE');
      let ownerId = 0;
      try {
        const result = tenantDb.prepare(`
          INSERT INTO employees (
            uid, nik, full_name, email, password_hash, role, division, position,
            shift_name, shift_start, shift_end, required_photo_mode,
            salary_type, base_salary, daily_salary, allowance_transport, allowance_meal,
            allowance_position, is_active, created_at
          ) VALUES (?, ?, ?, ?, ?, 'admin', 'Manajemen', 'Pemilik Perusahaan',
            'Reguler Pagi', '08:00', '17:00', 'selfie',
            'monthly', 0, 0, 0, 0, 0, 1, ?)
        `).run(
          ownerUid,
          ownerNik,
          parsed.data.ownerName,
          parsed.data.email.toLowerCase(),
          hashPassword(parsed.data.password),
          now.iso,
        );
        ownerId = Number(result.lastInsertRowid);
        tenantDb.prepare(
          "INSERT INTO company_memberships (company_id, employee_id, role, status, created_at) VALUES (1, ?, 'owner', 'active', ?)",
        ).run(ownerId, now.iso);
        tenantDb.exec('COMMIT');
      } catch (error) {
        tenantDb.exec('ROLLBACK');
        throw error;
      }
      registry.prepare("UPDATE companies SET status = 'active', updated_at = ? WHERE id = ?").run(now.iso, companyId);

      const profile = runWithCompanyContext(companyId, () => getEmployeeById(ownerId)!);
      const settings = runWithCompanyContext(companyId, () => getSettingsFromDb());
      resetLoginRateLimit(registrationKey);
      const token = signJwt({
        sub: profile.id,
        uid: profile.uid,
        email: profile.email,
        role: profile.role,
        companyId,
      });
      return res.status(201).json({
        token,
        user: profile,
        settings,
        effectivePhotoMode: resolveEffectivePhotoMode(profile, settings),
        company: { id: companyId, name: parsed.data.companyName, slug: companySlug },
      });
    } catch (error) {
      if (companyId > 0) {
        registry.prepare('DELETE FROM companies WHERE id = ?').run(companyId);
      }
      const message = error instanceof Error ? error.message : '';
      if (/UNIQUE|constraint/i.test(message)) {
        return res.status(409).json({ error: 'Email tersebut sudah digunakan pada workspace ini.' });
      }
      console.error('Company registration failed:', error);
      return res.status(500).json({ error: 'Pendaftaran perusahaan gagal. Silakan coba kembali.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const ipKey = req.ip || 'unknown';
    const rate = checkLoginRateLimit(ipKey);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: `Terlalu banyak percobaan masuk. Silakan coba lagi dalam ${rate.retryAfterSeconds} detik.`,
      });
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Email/NIK dan kata sandi wajib diisi.' });
    }

    const identifier = parsed.data.identifier.trim().toLowerCase();
    const registry = getCompanyRegistryDb();
    const company = registry.prepare(
      "SELECT id, name, slug FROM companies WHERE slug = ? AND status = 'active'",
    ).get(parsed.data.companySlug) as { id: number; name: string; slug: string } | undefined;
    if (!company) {
      return res.status(401).json({ error: 'Kode perusahaan tidak ditemukan atau belum aktif.' });
    }

    return runWithCompanyContext(company.id, () => {
      const db = getDb();
      const row = db
        .prepare(
          `SELECT * FROM employees
           WHERE (LOWER(email) = ? OR LOWER(nik) = ?) AND is_active = 1
           LIMIT 1`,
        )
        .get(identifier, identifier) as Record<string, unknown> | undefined;

      if (!row || !verifyPassword(parsed.data.password, String(row.password_hash))) {
        return res.status(401).json({ error: 'Email/NIK atau kata sandi salah.' });
      }

      resetLoginRateLimit(ipKey);
      const profile = mapEmployeeRow(row);
      const token = signJwt({
        sub: profile.id,
        uid: profile.uid,
        email: profile.email,
        role: profile.role,
        companyId: company.id,
      });
      const settings = getSettingsFromDb();

      return res.json({
        token,
        user: profile,
        settings,
        effectivePhotoMode: resolveEffectivePhotoMode(profile, settings),
        company,
      });
    });
  });

  app.post('/api/auth/firebase', async (req, res) => {
    const schema = z.object({
      idToken: z.string().min(20),
      companySlug: z.string().min(2).max(100).default('tangcity-mall'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Token Firebase atau kode perusahaan tidak valid.' });
    }
    try {
      const decoded = await verifyFirebaseIdToken(parsed.data.idToken);
      const email = (decoded.email || '').toLowerCase();
      if (!email || !decoded.email_verified) {
        return res.status(403).json({ error: 'Akun Google harus memiliki email terverifikasi.' });
      }
      const company = getCompanyRegistryDb().prepare(
        "SELECT id, name, slug FROM companies WHERE slug = ? AND status = 'active'",
      ).get(parsed.data.companySlug) as { id: number; name: string; slug: string } | undefined;
      if (!company) {
        return res.status(401).json({ error: 'Kode perusahaan tidak ditemukan atau belum aktif.' });
      }
      return runWithCompanyContext(company.id, () => {
        const settings = getSettingsFromDb();
        const resolution = resolveGoogleSignIn(getDb(), {
          email,
          uid: decoded.uid,
          name: decoded.name,
          randomPasswordHash: hashPassword(Math.random().toString(36) + Date.now()),
          defaultWorkingDays: settings.defaultWorkingDays,
          payrollMode: settings.payrollMode,
          nowIso: getJakartaNow().iso,
          allowAutoProvision: company.id === 1,
          allowOwnerRecovery: company.id === 1,
        });
        if (resolution.kind === 'blocked') {
          return res.status(403).json({ error: resolution.message });
        }
        if (resolution.kind === 'created') {
          getDb().prepare(
            "INSERT OR IGNORE INTO company_memberships (company_id, employee_id, role, status, created_at) VALUES (1, ?, 'employee', 'active', ?)",
          ).run(Number(resolution.row.id), getJakartaNow().iso);
        }
        const profile = mapEmployeeRow(resolution.row);
        const token = signJwt({
          sub: profile.id,
          uid: profile.uid,
          email: profile.email,
          role: profile.role,
          companyId: company.id,
        });
        return res.json({
          token,
          user: profile,
          settings,
          effectivePhotoMode: resolveEffectivePhotoMode(profile, settings),
          company,
        });
      });
    } catch {
      return res.status(401).json({ error: 'Verifikasi Google Sign-In gagal.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const profile = getEmployeeById(req.auth!.employeeId)!;
    const settings = getSettingsFromDb();
    const db = getDb();
    const unread = db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE employee_id = ? AND is_read = 0')
      .get(profile.id) as { cnt: number };
    return res.json({
      user: profile,
      settings,
      effectivePhotoMode: resolveEffectivePhotoMode(profile, settings),
      unreadNotifications: unread.cnt,
    });
  });

  app.post('/api/auth/consent', requireAuth, (req: AuthedRequest, res) => {
    const now = getJakartaNow();
    const db = getDb();
    db.prepare('UPDATE employees SET consent_accepted_at = ? WHERE id = ?').run(
      now.iso,
      req.auth!.employeeId,
    );
    return res.json({ consentAcceptedAt: now.iso });
  });

  // --- PRIVATE SIGNED ASSET ROUTES ---
  app.get('/api/photos/:filename', (req, res) => {
    const filename = req.params.filename;
    const owner = Number(req.query.owner);
    const companyId = Number(req.query.company ?? 1);
    const exp = Number(req.query.exp);
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
    const activeCompany = Number.isSafeInteger(companyId) && companyId >= 1
      ? getCompanyRegistryDb().prepare("SELECT id FROM companies WHERE id = ? AND status = 'active'").get(companyId)
      : null;
    if (!activeCompany) {
      return res.status(403).json({ error: 'Workspace file tidak aktif atau tidak valid.' });
    }

    return runWithCompanyContext(companyId, () => {
      if (!verifyAssetSignature('photo', filename, owner, exp, sig, companyId)) {
        return res.status(403).json({ error: 'Akses foto tidak sah atau tautan kedaluwarsa.' });
      }
      const asset = resolvePrivateAsset('photo', filename);
      if (!asset) {
        return res.status(404).json({ error: 'Foto tidak ditemukan.' });
      }
      res.setHeader('Content-Type', asset.contentType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      return res.sendFile(asset.filePath);
    });
  });

  app.get('/api/attachments/:filename', (req, res) => {
    const filename = req.params.filename;
    const owner = Number(req.query.owner);
    const companyId = Number(req.query.company ?? 1);
    const exp = Number(req.query.exp);
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
    const activeCompany = Number.isSafeInteger(companyId) && companyId >= 1
      ? getCompanyRegistryDb().prepare("SELECT id FROM companies WHERE id = ? AND status = 'active'").get(companyId)
      : null;
    if (!activeCompany) {
      return res.status(403).json({ error: 'Workspace file tidak aktif atau tidak valid.' });
    }

    return runWithCompanyContext(companyId, () => {
      if (!verifyAssetSignature('attachment', filename, owner, exp, sig, companyId)) {
        return res.status(403).json({ error: 'Akses lampiran tidak sah atau tautan kedaluwarsa.' });
      }
      const asset = resolvePrivateAsset('attachment', filename);
      if (!asset) {
        return res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
      }
      res.setHeader('Content-Type', asset.contentType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      return res.sendFile(asset.filePath);
    });
  });

  // --- ATTENDANCE (EMPLOYEE & ADMIN) ---
  app.get('/api/attendance/today', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const now = getJakartaNow();
    const emp = getEmployeeById(req.auth!.employeeId)!;
    const settings = getSettingsFromDb();

    const row = db
      .prepare(
        `SELECT a.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
         FROM attendance_records a
         JOIN employees e ON e.id = a.employee_id
         WHERE a.employee_id = ? AND a.work_date = ?`,
      )
      .get(emp.id, now.date) as Record<string, unknown> | undefined;

    const holiday = db
      .prepare('SELECT * FROM holidays WHERE holiday_date = ?')
      .get(now.date) as { holiday_date: string; description: string } | undefined;
    const shiftRow = db.prepare(
      'SELECT * FROM employee_shift_schedules WHERE employee_id = ? AND work_date = ? LIMIT 1',
    ).get(emp.id, now.date) as Record<string, unknown> | undefined;
    const shiftSchedule = shiftRow ? {
      id: Number(shiftRow.id),
      shiftName: String(shiftRow.shift_name),
      shiftStart: String(shiftRow.shift_start),
      shiftEnd: String(shiftRow.shift_end),
      isDayOff: Number(shiftRow.is_day_off) === 1,
      notes: shiftRow.notes ? String(shiftRow.notes) : null,
    } : null;

    return res.json({
      serverDate: now.date,
      serverTimeHHMM: now.hhmm,
      serverIso: now.iso,
      todayRecord: row ? mapAttendanceRow(row) : null,
      effectivePhotoMode: resolveEffectivePhotoMode(emp, settings),
      holiday: holiday ? { date: holiday.holiday_date, description: holiday.description } : null,
      shiftSchedule,
      settings,
    });
  });

  const clockPayloadSchema = z.object({
    photoDataUrl: z.string().min(50),
    photoMode: z.enum(['selfie', 'location']),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    deviceInfo: z.string().max(180).optional(),
  });

  app.post('/api/attendance/check-in', requireAuth, (req: AuthedRequest, res) => {
    const parsed = clockPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Data foto dan koordinat GPS absen masuk tidak lengkap.' });
    }
    const emp = getEmployeeById(req.auth!.employeeId)!;
    if (!emp.consentAcceptedAt) {
      return res.status(403).json({
        error: 'Anda harus menyetujui kebijakan penggunaan data foto dan lokasi terlebih dahulu.',
      });
    }

    const settings = getSettingsFromDb();
    const requiredMode = resolveEffectivePhotoMode(emp, settings);
    if (requiredMode !== 'any' && parsed.data.photoMode !== requiredMode) {
      return res.status(400).json({
        error: `Kebijakan divisi Anda mewajibkan foto mode ${requiredMode === 'selfie' ? 'Selfie (Kamera Depan)' : 'Lokasi Kerja (Kamera Belakang)'}.`,
      });
    }

    const db = getDb();
    const now = getJakartaNow();
    const assignedShift = db.prepare(
      'SELECT shift_name, shift_start, shift_end, is_day_off FROM employee_shift_schedules WHERE employee_id = ? AND work_date = ? LIMIT 1',
    ).get(emp.id, now.date) as { shift_name: string; shift_start: string; shift_end: string; is_day_off: number } | undefined;
    const holidayToday = db.prepare(
      'SELECT description FROM holidays WHERE holiday_date = ? LIMIT 1',
    ).get(now.date) as { description: string } | undefined;
    if (assignedShift?.is_day_off === 1) {
      return res.status(403).json({ error: 'Hari ini Anda dijadwalkan libur. Hubungi Admin/HRD jika jadwal perlu diubah.' });
    }
    if (holidayToday && !assignedShift) {
      return res.status(403).json({ error: `Hari ini libur perusahaan: ${holidayToday.description}. Hubungi Admin/HRD jika Anda dijadwalkan masuk.` });
    }
    const effectiveShiftStart = assignedShift?.shift_start || emp.shiftStart;
    const existing = db
      .prepare('SELECT id FROM attendance_records WHERE employee_id = ? AND work_date = ?')
      .get(emp.id, now.date);
    if (existing) {
      return res.status(409).json({ error: 'Anda sudah melakukan absen masuk untuk hari ini.' });
    }

    let photoFilename: string;
    try {
      photoFilename = saveAttendancePhoto(parsed.data.photoDataUrl);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Foto absensi gagal diproses.',
      });
    }

    const geo = evaluateGeofence(
      parsed.data.latitude,
      parsed.data.longitude,
      settings.officeLat,
      settings.officeLng,
      settings.geofenceRadiusMeters,
    );
    const classification = classifyCheckInStatus(
      now.hhmm,
      effectiveShiftStart,
      settings.lateToleranceMinutes,
    );

    const verificationStatus = geo.withinRadius ? 'Disetujui' : 'Menunggu';
    const verificationNote = geo.withinRadius
      ? null
      : `Di luar radius geofence kantor (${geo.distanceMeters} m > ${settings.geofenceRadiusMeters} m). Menunggu tinjauan HRD.`;

    const result = db
      .prepare(
        `INSERT INTO attendance_records (
          employee_id, work_date, check_in_at, status, verification_status, verification_note,
          photo_mode, check_in_photo_path, check_in_lat, check_in_lng, check_in_distance_m,
          device_info, late_minutes, overtime_minutes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        emp.id,
        now.date,
        now.iso,
        classification.status,
        verificationStatus,
        verificationNote,
        parsed.data.photoMode,
        photoFilename,
        parsed.data.latitude,
        parsed.data.longitude,
        geo.distanceMeters,
        (parsed.data.deviceInfo || req.headers['user-agent'] || 'Perangkat Browser').slice(0, 180),
        classification.lateMinutes,
        0,
        now.iso,
      );

    const created = db
      .prepare(
        `SELECT a.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
         FROM attendance_records a JOIN employees e ON e.id = a.employee_id WHERE a.id = ?`,
      )
      .get(Number(result.lastInsertRowid)) as Record<string, unknown>;

    return res.status(201).json({
      record: mapAttendanceRow(created),
      geofence: geo,
      serverTimeHHMM: now.hhmm,
    });
  });

  app.post('/api/attendance/check-out', requireAuth, (req: AuthedRequest, res) => {
    const parsed = clockPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Data foto dan koordinat GPS absen pulang tidak lengkap.' });
    }
    const emp = getEmployeeById(req.auth!.employeeId)!;
    const settings = getSettingsFromDb();
    const requiredMode = resolveEffectivePhotoMode(emp, settings);
    if (requiredMode !== 'any' && parsed.data.photoMode !== requiredMode) {
      return res.status(400).json({
        error: `Kebijakan divisi Anda mewajibkan foto mode ${requiredMode === 'selfie' ? 'Selfie' : 'Lokasi Kerja'}.`,
      });
    }

    const db = getDb();
    const now = getJakartaNow();
    const existing = db
      .prepare('SELECT * FROM attendance_records WHERE employee_id = ? AND work_date = ?')
      .get(emp.id, now.date) as Record<string, unknown> | undefined;

    if (!existing || !existing.check_in_at) {
      return res.status(400).json({ error: 'Anda belum melakukan absen masuk hari ini.' });
    }
    if (existing.check_out_at) {
      return res.status(409).json({ error: 'Anda sudah melakukan absen pulang hari ini.' });
    }

    let photoFilename: string;
    try {
      photoFilename = saveAttendancePhoto(parsed.data.photoDataUrl);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Foto absensi gagal diproses.',
      });
    }

    const geo = evaluateGeofence(
      parsed.data.latitude,
      parsed.data.longitude,
      settings.officeLat,
      settings.officeLng,
      settings.geofenceRadiusMeters,
    );
    const overtimeMinutes = calculateOvertimeMinutes(now.hhmm, emp.shiftEnd);

    db.prepare(
      `UPDATE attendance_records
       SET check_out_at = ?, check_out_photo_path = ?,
           check_out_lat = ?, check_out_lng = ?, check_out_distance_m = ?,
           overtime_minutes = ?
       WHERE id = ?`,
    ).run(
      now.iso,
      photoFilename,
      parsed.data.latitude,
      parsed.data.longitude,
      geo.distanceMeters,
      overtimeMinutes,
      Number(existing.id),
    );

    const updated = db
      .prepare(
        `SELECT a.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
         FROM attendance_records a JOIN employees e ON e.id = a.employee_id WHERE a.id = ?`,
      )
      .get(Number(existing.id)) as Record<string, unknown>;

    return res.json({
      record: mapAttendanceRow(updated),
      geofence: geo,
      serverTimeHHMM: now.hhmm,
    });
  });

  app.get('/api/attendance', requireAuth, (req: AuthedRequest, res) => {
    const isAdmin = req.auth!.role === 'admin';
    const records = queryAttendanceWithFilters({
      employeeId: isAdmin
        ? req.query.employeeId
          ? Number(req.query.employeeId)
          : undefined
        : req.auth!.employeeId,
      date: typeof req.query.date === 'string' && req.query.date ? req.query.date : undefined,
      month: typeof req.query.month === 'string' && req.query.month ? req.query.month : undefined,
      division:
        isAdmin && typeof req.query.division === 'string' && req.query.division
          ? req.query.division
          : undefined,
      verificationStatus:
        isAdmin &&
        typeof req.query.verificationStatus === 'string' &&
        req.query.verificationStatus
          ? req.query.verificationStatus
          : undefined,
      search:
        isAdmin && typeof req.query.search === 'string' && req.query.search
          ? req.query.search
          : undefined,
    });
    return res.json({ records });
  });

  app.delete('/api/attendance/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: 'ID absensi tidak valid.' });
    }
    const db = getDb();
    const existing = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(id) as
      | Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: 'Data absensi tidak ditemukan.' });
    const now = getJakartaNow();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`INSERT INTO record_deletion_audit
        (entity_type, record_id, employee_id, deleted_by, snapshot_json, created_at)
        VALUES ('attendance', ?, ?, ?, ?, ?)`).run(
          id, Number(existing.employee_id), req.auth!.employeeId, JSON.stringify(existing), now.iso,
        );
      db.prepare('DELETE FROM attendance_records WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return res.json({ ok: true, id });
  });

  app.patch('/api/attendance/:id/verify', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      verificationStatus: z.enum(['Disetujui', 'Ditolak']),
      verificationNote: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Status verifikasi tidak valid.' });
    }
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      return res.status(404).json({ error: 'Data absensi tidak ditemukan.' });
    }

    const nextStatus =
      parsed.data.verificationStatus === 'Ditolak' ? 'Alpha' : String(existing.status);

    db.prepare(
      `UPDATE attendance_records
       SET verification_status = ?, verification_note = ?, status = ?
       WHERE id = ?`,
    ).run(
      parsed.data.verificationStatus,
      parsed.data.verificationNote || null,
      nextStatus,
      id,
    );

    const now = getJakartaNow();
    db.prepare(
      'INSERT INTO notifications (employee_id, title, message, is_read, created_at) VALUES (?, ?, ?, 0, ?)',
    ).run(
      Number(existing.employee_id),
      `Verifikasi Absensi ${String(existing.work_date)}`,
      `Absensi tanggal ${String(existing.work_date)} berstatus ${parsed.data.verificationStatus}.${parsed.data.verificationNote ? ` Catatan: ${parsed.data.verificationNote}` : ''}`,
      now.iso,
    );

    const updated = db
      .prepare(
        `SELECT a.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
         FROM attendance_records a JOIN employees e ON e.id = a.employee_id WHERE a.id = ?`,
      )
      .get(id) as Record<string, unknown>;

    return res.json({ record: mapAttendanceRow(updated) });
  });

  // --- LEAVE REQUESTS ---
  app.get('/api/leaves', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const isAdmin = req.auth!.role === 'admin';
    const sql = isAdmin
      ? `SELECT l.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
         FROM leave_requests l JOIN employees e ON e.id = l.employee_id
         ORDER BY l.created_at DESC LIMIT 200`
      : `SELECT l.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
         FROM leave_requests l JOIN employees e ON e.id = l.employee_id
         WHERE l.employee_id = ?
         ORDER BY l.created_at DESC LIMIT 100`;
    const rows = (
      isAdmin ? db.prepare(sql).all() : db.prepare(sql).all(req.auth!.employeeId)
    ) as Array<Record<string, unknown>>;
    return res.json({ leaves: rows.map(mapLeaveRow) });
  });

  app.post('/api/leaves', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      leaveType: z.enum(['Izin', 'Sakit', 'Cuti']),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reason: z.string().min(5).max(500),
      attachmentDataUrl: z.string().optional(),
      attachmentName: z.string().max(100).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Lengkapi jenis izin, tanggal, dan alasan (min. 5 karakter).' });
    }
    if (parsed.data.endDate < parsed.data.startDate) {
      return res.status(400).json({ error: 'Tanggal selesai tidak boleh sebelum tanggal mulai.' });
    }

    let attachmentPath: string | null = null;
    let safeAttachmentName: string | null = null;
    if (parsed.data.attachmentDataUrl) {
      try {
        const saved = saveLeaveAttachment(
          parsed.data.attachmentDataUrl,
          parsed.data.attachmentName || 'lampiran',
        );
        attachmentPath = saved.filename;
        safeAttachmentName = saved.safeOriginalName;
      } catch (err) {
        return res.status(400).json({
          error: err instanceof Error ? err.message : 'Lampiran gagal disimpan.',
        });
      }
    }

    const db = getDb();
    const now = getJakartaNow();
    const resInsert = db
      .prepare(
        `INSERT INTO leave_requests (
          employee_id, leave_type, start_date, end_date, reason,
          attachment_path, attachment_name, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Menunggu', ?)`,
      )
      .run(
        req.auth!.employeeId,
        parsed.data.leaveType,
        parsed.data.startDate,
        parsed.data.endDate,
        parsed.data.reason.trim(),
        attachmentPath,
        safeAttachmentName,
        now.iso,
      );

    const created = db
      .prepare(
        `SELECT l.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
         FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE l.id = ?`,
      )
      .get(Number(resInsert.lastInsertRowid)) as Record<string, unknown>;

    return res.status(201).json({ leave: mapLeaveRow(created) });
  });

  app.delete('/api/leaves/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: 'ID pengajuan cuti tidak valid.' });
    }
    const db = getDb();
    const existing = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id) as
      | Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: 'Pengajuan izin/cuti tidak ditemukan.' });
    const now = getJakartaNow();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`INSERT INTO record_deletion_audit
        (entity_type, record_id, employee_id, deleted_by, snapshot_json, created_at)
        VALUES ('leave', ?, ?, ?, ?, ?)`).run(
          id, Number(existing.employee_id), req.auth!.employeeId, JSON.stringify(existing), now.iso,
        );
      db.prepare('DELETE FROM leave_requests WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return res.json({ ok: true, id });
  });

  app.patch('/api/leaves/:id/review', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['Disetujui', 'Ditolak']),
      reviewNote: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Keputusan persetujuan tidak valid.' });
    }
    const id = Number(req.params.id);
    const db = getDb();
    const leaveRow = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!leaveRow) {
      return res.status(404).json({ error: 'Pengajuan izin/cuti tidak ditemukan.' });
    }

    const now = getJakartaNow();
    db.prepare(
      `UPDATE leave_requests
       SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = ?
       WHERE id = ?`,
    ).run(
      parsed.data.status,
      req.auth!.employeeId,
      parsed.data.reviewNote || null,
      now.iso,
      id,
    );

    if (parsed.data.status === 'Disetujui') {
      const start = new Date(`${String(leaveRow.start_date)}T00:00:00Z`);
      const end = new Date(`${String(leaveRow.end_date)}T00:00:00Z`);
      for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        const day = d.getUTCDay();
        if (day === 0 || day === 6) continue;
        const ymd = d.toISOString().slice(0, 10);
        db.prepare(
          `INSERT INTO attendance_records (
            employee_id, work_date, status, verification_status, verification_note,
            late_minutes, overtime_minutes, created_at
          ) VALUES (?, ?, ?, 'Disetujui', ?, 0, 0, ?)
          ON CONFLICT(employee_id, work_date) DO UPDATE SET
            status = excluded.status,
            verification_status = 'Disetujui',
            verification_note = excluded.verification_note`,
        ).run(
          Number(leaveRow.employee_id),
          ymd,
          String(leaveRow.leave_type),
          `Persetujuan ${String(leaveRow.leave_type)} oleh HRD`,
          now.iso,
        );
      }
    }

    db.prepare(
      'INSERT INTO notifications (employee_id, title, message, is_read, created_at) VALUES (?, ?, ?, 0, ?)',
    ).run(
      Number(leaveRow.employee_id),
      `Pengajuan ${String(leaveRow.leave_type)} ${parsed.data.status}`,
      `Pengajuan ${String(leaveRow.leave_type)} (${String(leaveRow.start_date)} s.d. ${String(leaveRow.end_date)}) telah ${parsed.data.status.toLowerCase()}.`,
      now.iso,
    );

    const updated = db
      .prepare(
        `SELECT l.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division
         FROM leave_requests l JOIN employees e ON e.id = l.employee_id WHERE l.id = ?`,
      )
      .get(id) as Record<string, unknown>;

    return res.json({ leave: mapLeaveRow(updated) });
  });

  // --- ADMIN DASHBOARD & REPORTS ---
  app.get('/api/admin/dashboard', requireAuth, requireAdmin, (_req, res) => {
    const db = getDb();
    const now = getJakartaNow();

    const activeEmpCount = (
      db
        .prepare("SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1 AND role = 'employee'")
        .get() as { cnt: number }
    ).cnt;

    const todayRows = db
      .prepare(
        `SELECT a.status, a.verification_status
         FROM attendance_records a
         JOIN employees e ON e.id = a.employee_id
         WHERE a.work_date = ? AND e.is_active = 1 AND e.role = 'employee'`,
      )
      .all(now.date) as Array<{ status: string; verification_status: string }>;

    let presentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    for (const r of todayRows) {
      if (r.status === 'Hadir') presentCount += 1;
      else if (r.status === 'Terlambat') lateCount += 1;
      else if (['Izin', 'Sakit', 'Cuti'].includes(r.status)) leaveCount += 1;
    }
    const accounted = presentCount + lateCount + leaveCount;
    const notCheckedInCount = Math.max(0, activeEmpCount - accounted);

    const pendingVerifications = (
      db
        .prepare("SELECT COUNT(*) as cnt FROM attendance_records WHERE verification_status = 'Menunggu'")
        .get() as { cnt: number }
    ).cnt;
    const pendingLeaves = (
      db.prepare("SELECT COUNT(*) as cnt FROM leave_requests WHERE status = 'Menunggu'").get() as {
        cnt: number;
      }
    ).cnt;

    const weeklySeries: DashboardSummary['weeklySeries'] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(`${now.date}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - offset);
      const ymd = d.toISOString().slice(0, 10);
      const label = new Intl.DateTimeFormat('id-ID', {
        weekday: 'short',
        day: '2-digit',
        timeZone: 'UTC',
      }).format(d);

      const dayRows = db
        .prepare(
          `SELECT status FROM attendance_records WHERE work_date = ?`,
        )
        .all(ymd) as Array<{ status: string }>;

      let hadir = 0;
      let terlambat = 0;
      let izin = 0;
      let alpha = 0;
      for (const r of dayRows) {
        if (r.status === 'Hadir') hadir += 1;
        else if (r.status === 'Terlambat') terlambat += 1;
        else if (['Izin', 'Sakit', 'Cuti'].includes(r.status)) izin += 1;
        else if (r.status === 'Alpha') alpha += 1;
      }
      weeklySeries.push({ date: ymd, label, hadir, terlambat, izin, alpha });
    }

    const summary: DashboardSummary = {
      todayDate: now.date,
      totalEmployees: activeEmpCount,
      presentCount,
      lateCount,
      leaveCount,
      notCheckedInCount,
      pendingVerifications,
      pendingLeaves,
      weeklySeries,
    };
    return res.json(summary);
  });

  app.get('/api/reports/export', requireAuth, requireAdmin, async (req, res) => {
    const format = typeof req.query.format === 'string' ? req.query.format : 'csv';
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const month = typeof req.query.month === 'string' ? req.query.month : '';
    const division = typeof req.query.division === 'string' ? req.query.division : '';
    const search = typeof req.query.search === 'string' ? req.query.search : '';

    const records = queryAttendanceWithFilters({
      date: date || undefined,
      month: month || undefined,
      division: division || undefined,
      search: search || undefined,
    });
    const settings = getSettingsFromDb();
    const filterLabel =
      [date && `Tanggal ${date}`, month && `Bulan ${month}`, division && `Divisi ${division}`]
        .filter(Boolean)
        .join(' · ') || 'Semua Data';

    if (format === 'xls') {
      const html = generateAttendanceExcelHtml(records);
      res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="laporan-absensi-${month || date || 'semua'}.xls"`,
      );
      return res.send(html);
    }

    if (format === 'pdf') {
      const pdfBuf = await generateAttendanceReportPdfBuffer(records, settings, filterLabel);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="laporan-absensi-${month || date || 'semua'}.pdf"`,
      );
      return res.send(pdfBuf);
    }

    const csv = generateAttendanceCsv(records);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="laporan-absensi-${month || date || 'semua'}.csv"`,
    );
    return res.send(csv);
  });

  // --- EMPLOYEES CRUD (ADMIN) ---
  app.get('/api/employees', requireAuth, requireAdmin, (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM employees WHERE is_active = 1 ORDER BY role ASC, nik ASC')
      .all() as Array<Record<string, unknown>>;
    return res.json({ employees: rows.map(mapEmployeeRow) });
  });

  const employeePayloadSchema = z.object({
    nik: z.string().min(2).max(32),
    fullName: z.string().min(2).max(120),
    email: z.string().email().max(160),
    password: z.string().min(6).max(128).optional(),
    role: z.enum(['admin', 'employee']),
    division: z.string().min(2).max(80),
    position: z.string().min(2).max(80),
    shiftName: z.string().min(2).max(40),
    shiftStart: z.string().regex(/^\d{2}:\d{2}$/),
    shiftEnd: z.string().regex(/^\d{2}:\d{2}$/),
    requiredPhotoMode: z.enum(['selfie', 'location', 'any']),
    salaryType: z.enum(['monthly', 'daily']).default('monthly'),
    baseSalary: z.number().min(0),
    dailySalary: z.number().min(0).optional(),
    allowanceTransport: z.number().min(0),
    allowanceMeal: z.number().min(0),
    allowancePosition: z.number().min(0),
  });

  app.post('/api/employees', requireAuth, requireAdmin, (req, res) => {
    const parsed = employeePayloadSchema.safeParse(req.body);
    if (!parsed.success || !parsed.data.password) {
      return res.status(400).json({
        error: 'Lengkapi seluruh data karyawan termasuk kata sandi minimal 6 karakter.',
      });
    }
    const db = getDb();
    const now = getJakartaNow();
    const settings = getSettingsFromDb();
    const uid = parsed.data.nik.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    const rawDaily = Math.round(parsed.data.dailySalary ?? 0);
    const rawBase = Math.round(parsed.data.baseSalary);
    const dailySalary =
      rawDaily > 0 ? rawDaily : deriveDailySalary(rawBase, settings.defaultWorkingDays);
    const baseSalary =
      rawBase > 0 ? rawBase : deriveMonthlySalary(dailySalary, settings.defaultWorkingDays);

    try {
      db.exec('BEGIN IMMEDIATE');
      const insert = db
        .prepare(
          `INSERT INTO employees (
            uid, nik, full_name, email, password_hash, role, division, position,
            shift_name, shift_start, shift_end, required_photo_mode,
            salary_type, base_salary, daily_salary, allowance_transport, allowance_meal, allowance_position,
            is_active, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(
          uid,
          parsed.data.nik.trim().toUpperCase(),
          parsed.data.fullName.trim(),
          parsed.data.email.trim().toLowerCase(),
          hashPassword(parsed.data.password),
          parsed.data.role,
          parsed.data.division.trim(),
          parsed.data.position.trim(),
          parsed.data.shiftName.trim(),
          parsed.data.shiftStart,
          parsed.data.shiftEnd,
          parsed.data.requiredPhotoMode,
          parsed.data.salaryType,
          baseSalary,
          dailySalary,
          Math.round(parsed.data.allowanceTransport),
          Math.round(parsed.data.allowanceMeal),
          Math.round(parsed.data.allowancePosition),
          now.iso,
        );
      db.prepare(
        'INSERT INTO company_memberships (company_id, employee_id, role, status, created_at) VALUES (1, ?, ?, \'active\', ?)',
      ).run(Number(insert.lastInsertRowid), parsed.data.role === 'admin' ? 'hrd' : 'employee', now.iso);
      db.exec('COMMIT');
      const created = getEmployeeById(Number(insert.lastInsertRowid));
      return res.status(201).json({ employee: created });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* transaksi mungkin sudah di-commit */ }
      return res.status(409).json({ error: 'NIK atau Email sudah terdaftar pada sistem.' });
    }
  });

  app.put('/api/employees/:id', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const parsed = employeePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Format data karyawan tidak valid.' });
    }
    const db = getDb();
    const existing = getEmployeeById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Data karyawan tidak ditemukan.' });
    }
    const membership = db.prepare(
      'SELECT role FROM company_memberships WHERE company_id = 1 AND employee_id = ?',
    ).get(id) as { role: string } | undefined;
    if (membership?.role === 'owner' && parsed.data.role !== 'admin') {
      return res.status(403).json({ error: 'Peran pemilik perusahaan tidak dapat diturunkan.' });
    }

    const settings = getSettingsFromDb();
    const rawDaily = Math.round(parsed.data.dailySalary ?? 0);
    const rawBase = Math.round(parsed.data.baseSalary);
    const dailySalary =
      rawDaily > 0 ? rawDaily : deriveDailySalary(rawBase, settings.defaultWorkingDays);
    const baseSalary =
      rawBase > 0 ? rawBase : deriveMonthlySalary(dailySalary, settings.defaultWorkingDays);

    try {
      db.exec('BEGIN IMMEDIATE');
      db.prepare(
        `UPDATE employees SET
          nik = ?, full_name = ?, email = ?, role = ?, division = ?, position = ?,
          shift_name = ?, shift_start = ?, shift_end = ?, required_photo_mode = ?,
          salary_type = ?, base_salary = ?, daily_salary = ?, allowance_transport = ?, allowance_meal = ?, allowance_position = ?
         WHERE id = ?`,
      ).run(
        parsed.data.nik.trim().toUpperCase(),
        parsed.data.fullName.trim(),
        parsed.data.email.trim().toLowerCase(),
        parsed.data.role,
        parsed.data.division.trim(),
        parsed.data.position.trim(),
        parsed.data.shiftName.trim(),
        parsed.data.shiftStart,
        parsed.data.shiftEnd,
        parsed.data.requiredPhotoMode,
        parsed.data.salaryType,
        baseSalary,
        dailySalary,
        Math.round(parsed.data.allowanceTransport),
        Math.round(parsed.data.allowanceMeal),
        Math.round(parsed.data.allowancePosition),
        id,
      );
      db.prepare(
        "UPDATE company_memberships SET role = ? WHERE company_id = 1 AND employee_id = ? AND role <> 'owner'",
      ).run(parsed.data.role === 'admin' ? 'hrd' : 'employee', id);

      if (parsed.data.password) {
        db.prepare('UPDATE employees SET password_hash = ? WHERE id = ?').run(
          hashPassword(parsed.data.password),
          id,
        );
      }
      db.exec('COMMIT');

      return res.json({ employee: getEmployeeById(id) });
    } catch {
      try { db.exec('ROLLBACK'); } catch { /* transaksi mungkin sudah di-commit */ }
      return res.status(409).json({ error: 'NIK atau Email bentrok dengan karyawan lain.' });
    }
  });

  app.delete('/api/employees/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (id === req.auth!.employeeId) {
      return res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
    }
    const db = getDb();
    const membership = db.prepare(
      'SELECT role FROM company_memberships WHERE company_id = 1 AND employee_id = ?',
    ).get(id) as { role: string } | undefined;
    if (membership?.role === 'owner') {
      return res.status(403).json({ error: 'Pemilik workspace tidak dapat dinonaktifkan dari menu karyawan.' });
    }
    db.prepare('UPDATE employees SET is_active = 0 WHERE id = ?').run(id);
    return res.json({ ok: true });
  });

  // Pratinjau dampak penghapusan permanen (read-only).
  app.get(
    '/api/employees/:id/deletion-impact',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID karyawan tidak valid.' });
      }
      const impact = getEmployeeDeletionImpact(getDb(), id);
      if (!impact) {
        return res.status(404).json({ error: 'Data karyawan tidak ditemukan.' });
      }
      return res.json({ impact, isSelf: id === req.auth!.employeeId });
    },
  );

  // Hapus permanen karyawan + absensi, izin/cuti, slip gaji, notifikasi (satu transaksi).
  const deleteEmployeeSchema = z.object({ confirmNik: z.string().min(1).max(64) });
  app.delete(
    '/api/employees/:id/permanent',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID karyawan tidak valid.' });
      }
      const parsed = deleteEmployeeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: 'Konfirmasi NIK wajib diisi untuk menghapus karyawan.' });
      }
      const targetMembership = getDb().prepare(
        'SELECT role FROM company_memberships WHERE company_id = 1 AND employee_id = ?',
      ).get(id) as { role: string } | undefined;
      if (targetMembership?.role === 'owner') {
        return res.status(403).json({ error: 'Pemilik workspace tidak dapat dihapus.' });
      }
      const actor = getEmployeeById(req.auth!.employeeId);
      try {
        const result = deleteEmployeePermanently(getDb(), {
          employeeId: id,
          actorId: req.auth!.employeeId,
          actorName: actor?.fullName ?? req.auth!.email,
          confirmNik: parsed.data.confirmNik,
          nowIso: getJakartaNow().iso,
        });
        return res.json({ ok: true, result });
      } catch (err) {
        if (err instanceof EmployeeDeletionError) {
          return res.status(err.status).json({ error: err.message });
        }
        console.error('Gagal menghapus karyawan:', err);
        return res
          .status(500)
          .json({ error: 'Terjadi kesalahan server. Tidak ada data yang dihapus.' });
      }
    },
  );

  // --- PAYSLIPS ---
  app.get('/api/payslips', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const isAdmin = req.auth!.role === 'admin';
    const period = typeof req.query.period === 'string' && req.query.period ? req.query.period : '';

    const conditions: string[] = ['1 = 1'];
    const params: Array<string | number> = [];

    if (!isAdmin) {
      conditions.push("p.employee_id = ? AND p.status = 'Terbit'");
      params.push(req.auth!.employeeId);
    }
    if (period) {
      conditions.push('p.period = ?');
      params.push(period);
    }

    const sql = `
      SELECT p.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division, e.position as position
      FROM payslips p
      JOIN employees e ON e.id = p.employee_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.period DESC, e.nik ASC
    `;
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return res.json({ payslips: rows.map(mapPayslipRow) });
  });

  app.post('/api/payslips/generate', requireAuth, requireAdmin, (req, res) => {
    const schema = z.object({
      period: z.string().regex(/^\d{4}-\d{2}$/),
      workingDays: z.number().int().min(1).max(31).optional(),
      recalculateDrafts: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Format periode harus YYYY-MM.' });
    }

    const db = getDb();
    const settings = getSettingsFromDb();
    const now = getJakartaNow();
    const period = parsed.data.period;
    const workingDays = parsed.data.workingDays ?? settings.defaultWorkingDays;
    const recalculateDrafts = parsed.data.recalculateDrafts;

    const employees = db
      .prepare("SELECT * FROM employees WHERE is_active = 1 AND role = 'employee' ORDER BY id ASC")
      .all() as Array<Record<string, unknown>>;

    let generatedCount = 0;
    let updatedDraftCount = 0;
    for (const empRow of employees) {
      const emp = mapEmployeeRow(empRow);
      const existing = db
        .prepare('SELECT id, status, bonus, deduction_kasbon FROM payslips WHERE employee_id = ? AND period = ?')
        .get(emp.id, period) as
        | { id: number; status: string; bonus: number; deduction_kasbon: number }
        | undefined;

      if (existing && (!recalculateDrafts || existing.status !== 'Draft')) {
        continue;
      }

      const attRows = db
        .prepare(
          `SELECT status, late_minutes, overtime_minutes
           FROM attendance_records
           WHERE employee_id = ? AND substr(work_date, 1, 7) = ?`,
        )
        .all(emp.id, period) as Array<{
        status: string;
        late_minutes: number;
        overtime_minutes: number;
      }>;

      let presentDays = 0;
      let lateDays = 0;
      let lateMinutes = 0;
      let alphaDays = 0;
      let overtimeMinutes = 0;

      for (const a of attRows) {
        if (a.status === 'Hadir' || a.status === 'Terlambat') {
          presentDays += 1;
        }
        if (a.status === 'Terlambat') {
          lateDays += 1;
          lateMinutes += Number(a.late_minutes || 0);
        }
        if (a.status === 'Alpha') {
          alphaDays += 1;
        }
        overtimeMinutes += Number(a.overtime_minutes || 0);
      }

      const overtimeHours = Math.round((overtimeMinutes / 60) * 10) / 10;
      const calc = calculatePayslip({
        baseSalary: emp.baseSalary,
        salaryType: emp.salaryType,
        dailySalary: emp.dailySalary,
        allowanceTransport: emp.allowanceTransport,
        allowanceMeal: emp.allowanceMeal,
        allowancePosition: emp.allowancePosition,
        workingDays,
        presentDays,
        lateMinutes,
        alphaDays,
        overtimeHours,
        bonus: existing ? Number(existing.bonus || 0) : 0,
        kasbon: existing ? Number(existing.deduction_kasbon || 0) : 0,
        lateDeductionPerMinute: settings.lateDeductionPerMinute,
        bpjsKesRate: settings.bpjsKesRate,
        bpjsTkRate: settings.bpjsTkRate,
        pph21Enabled: settings.pph21Enabled,
        bpjsEnabled: settings.bpjsEnabled,
        overtimeMultiplier: settings.overtimeMultiplier,
      });

      if (existing) {
        db.prepare(
          `UPDATE payslips SET
            salary_type = ?, daily_salary = ?, pph21_applied = ?,
            working_days = ?, present_days = ?, late_days = ?, late_minutes = ?, alpha_days = ?, overtime_hours = ?,
            base_salary = ?, allowance_transport = ?, allowance_meal = ?, allowance_position = ?, overtime_pay = ?, bonus = ?,
            deduction_late = ?, deduction_alpha = ?, deduction_bpjs_kes = ?, deduction_bpjs_tk = ?, deduction_pph21 = ?, deduction_kasbon = ?,
            total_earnings = ?, total_deductions = ?, net_salary = ?, notes = ?
           WHERE id = ?`,
        ).run(
          emp.salaryType,
          calc.effectiveDailySalary,
          settings.pph21Enabled ? 1 : 0,
          workingDays,
          presentDays,
          lateDays,
          lateMinutes,
          alphaDays,
          overtimeHours,
          calc.effectiveBaseSalary,
          emp.allowanceTransport,
          emp.allowanceMeal,
          emp.allowancePosition,
          calc.overtimePay,
          calc.bonus,
          calc.deductionLate,
          calc.deductionAlpha,
          calc.deductionBpjsKes,
          calc.deductionBpjsTk,
          calc.deductionPph21,
          calc.deductionKasbon,
          calc.totalEarnings,
          calc.totalDeductions,
          calc.netSalary,
          'Dihitung ulang sesuai konfigurasi sistem penggajian terbaru.',
          existing.id,
        );
        updatedDraftCount += 1;
        continue;
      }

      const seqRow = db.prepare('SELECT COUNT(*) as cnt FROM payslips').get() as { cnt: number };
      const slipNumber = generateSlipNumber(emp.nik, period, seqRow.cnt + 1);

      db.prepare(
        `INSERT INTO payslips (
          employee_id, slip_number, period, status, salary_type, daily_salary, pph21_applied,
          working_days, present_days, late_days, late_minutes, alpha_days, overtime_hours,
          base_salary, allowance_transport, allowance_meal, allowance_position, overtime_pay, bonus,
          deduction_late, deduction_alpha, deduction_bpjs_kes, deduction_bpjs_tk, deduction_pph21, deduction_kasbon,
          total_earnings, total_deductions, net_salary, notes, published_at, created_at
        ) VALUES (?, ?, ?, 'Draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      ).run(
        emp.id,
        slipNumber,
        period,
        emp.salaryType,
        calc.effectiveDailySalary,
        settings.pph21Enabled ? 1 : 0,
        workingDays,
        presentDays,
        lateDays,
        lateMinutes,
        alphaDays,
        overtimeHours,
        calc.effectiveBaseSalary,
        emp.allowanceTransport,
        emp.allowanceMeal,
        emp.allowancePosition,
        calc.overtimePay,
        calc.bonus,
        calc.deductionLate,
        calc.deductionAlpha,
        calc.deductionBpjsKes,
        calc.deductionBpjsTk,
        calc.deductionPph21,
        calc.deductionKasbon,
        calc.totalEarnings,
        calc.totalDeductions,
        calc.netSalary,
        'Dihitung otomatis dari rekap absensi periode berjalan.',
        now.iso,
      );
      generatedCount += 1;
    }

    return res.json({ generatedCount, updatedDraftCount, period });
  });

  app.put('/api/payslips/:id', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      salaryType: z.enum(['monthly', 'daily']).optional(),
      dailySalary: z.number().min(0).optional(),
      pph21Applied: z.boolean().optional(),
      presentDays: z.number().int().min(0).max(31).optional(),
      baseSalary: z.number().min(0),
      allowanceTransport: z.number().min(0),
      allowanceMeal: z.number().min(0),
      allowancePosition: z.number().min(0),
      overtimePay: z.number().min(0),
      bonus: z.number().min(0),
      deductionLate: z.number().min(0),
      deductionAlpha: z.number().min(0),
      deductionBpjsKes: z.number().min(0),
      deductionBpjsTk: z.number().min(0),
      deductionPph21: z.number().min(0),
      deductionKasbon: z.number().min(0),
      notes: z.string().max(400).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Nominal komponen slip gaji tidak valid.' });
    }
    const d = parsed.data;
    const db = getDb();
    const current = db.prepare('SELECT * FROM payslips WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!current) {
      return res.status(404).json({ error: 'Slip gaji tidak ditemukan.' });
    }

    const pph21Applied = d.pph21Applied ?? Number(current.pph21_applied ?? 1) === 1;
    const deductionPph21 = pph21Applied ? Math.round(d.deductionPph21) : 0;
    const salaryType = d.salaryType ?? (current.salary_type === 'daily' ? 'daily' : 'monthly');
    const presentDays = d.presentDays ?? Number(current.present_days);
    const workingDays = Number(current.working_days || 22);
    const dailySalary =
      d.dailySalary !== undefined
        ? Math.round(d.dailySalary)
        : Number(current.daily_salary || deriveDailySalary(d.baseSalary, workingDays));

    const totalEarnings = Math.round(
      d.baseSalary + d.allowanceTransport + d.allowanceMeal + d.allowancePosition + d.overtimePay + d.bonus,
    );
    const totalDeductions = Math.round(
      d.deductionLate +
        d.deductionAlpha +
        d.deductionBpjsKes +
        d.deductionBpjsTk +
        deductionPph21 +
        d.deductionKasbon,
    );
    const netSalary = Math.max(0, totalEarnings - totalDeductions);

    db.prepare(
      `UPDATE payslips SET
        salary_type = ?, daily_salary = ?, pph21_applied = ?, present_days = ?,
        base_salary = ?, allowance_transport = ?, allowance_meal = ?, allowance_position = ?,
        overtime_pay = ?, bonus = ?, deduction_late = ?, deduction_alpha = ?,
        deduction_bpjs_kes = ?, deduction_bpjs_tk = ?, deduction_pph21 = ?, deduction_kasbon = ?,
        total_earnings = ?, total_deductions = ?, net_salary = ?, notes = ?
       WHERE id = ?`,
    ).run(
      salaryType,
      dailySalary,
      pph21Applied ? 1 : 0,
      presentDays,
      Math.round(d.baseSalary),
      Math.round(d.allowanceTransport),
      Math.round(d.allowanceMeal),
      Math.round(d.allowancePosition),
      Math.round(d.overtimePay),
      Math.round(d.bonus),
      Math.round(d.deductionLate),
      Math.round(d.deductionAlpha),
      Math.round(d.deductionBpjsKes),
      Math.round(d.deductionBpjsTk),
      deductionPph21,
      Math.round(d.deductionKasbon),
      totalEarnings,
      totalDeductions,
      netSalary,
      d.notes ?? null,
      id,
    );

    const updated = db
      .prepare(
        `SELECT p.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division, e.position as position
         FROM payslips p JOIN employees e ON e.id = p.employee_id WHERE p.id = ?`,
      )
      .get(id) as Record<string, unknown>;

    return res.json({ payslip: mapPayslipRow(updated) });
  });

  app.post('/api/payslips/:id/publish', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM payslips WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      return res.status(404).json({ error: 'Slip gaji tidak ditemukan.' });
    }
    const now = getJakartaNow();
    db.prepare("UPDATE payslips SET status = 'Terbit', published_at = ? WHERE id = ?").run(
      now.iso,
      id,
    );
    db.prepare(
      'INSERT INTO notifications (employee_id, title, message, is_read, created_at) VALUES (?, ?, ?, 0, ?)',
    ).run(
      Number(existing.employee_id),
      `Slip Gaji ${String(existing.period)} Terbit`,
      `Slip gaji periode ${String(existing.period)} (${String(existing.slip_number)}) telah diterbitkan dan siap diunduh.`,
      now.iso,
    );

    const updated = db
      .prepare(
        `SELECT p.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division, e.position as position
         FROM payslips p JOIN employees e ON e.id = p.employee_id WHERE p.id = ?`,
      )
      .get(id) as Record<string, unknown>;

    return res.json({ payslip: mapPayslipRow(updated) });
  });

  app.delete('/api/payslips/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const schema = z.object({ confirmSlipNumber: z.string().min(1).max(100) });
    const parsed = schema.safeParse(req.body);
    if (!Number.isSafeInteger(id) || id < 1 || !parsed.success) {
      return res.status(400).json({ error: 'Konfirmasi penghapusan slip gaji tidak valid.' });
    }
    const db = getDb();
    const existing = db.prepare('SELECT * FROM payslips WHERE id = ?').get(id) as
      | Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: 'Slip gaji tidak ditemukan.' });
    if (parsed.data.confirmSlipNumber.trim() !== String(existing.slip_number)) {
      return res.status(400).json({ error: 'Nomor slip tidak cocok. Penghapusan dibatalkan.' });
    }
    const now = getJakartaNow();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`INSERT INTO record_deletion_audit
        (entity_type, record_id, employee_id, deleted_by, snapshot_json, created_at)
        VALUES ('payslip', ?, ?, ?, ?, ?)`).run(
          id, Number(existing.employee_id), req.auth!.employeeId, JSON.stringify(existing), now.iso,
        );
      db.prepare('DELETE FROM payslips WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return res.json({ ok: true, id, archivedInAudit: true });
  });

  app.get('/api/payslips/:id/pdf', requireAuth, async (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const row = db
      .prepare(
        `SELECT p.*, e.full_name as employee_name, e.nik as employee_nik, e.division as division, e.position as position, e.email as employee_email
         FROM payslips p JOIN employees e ON e.id = p.employee_id WHERE p.id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!row) {
      return res.status(404).json({ error: 'Slip gaji tidak ditemukan.' });
    }

    const isAdmin = req.auth!.role === 'admin';
    const isOwner = Number(row.employee_id) === req.auth!.employeeId;
    if (!isAdmin && (!isOwner || String(row.status) !== 'Terbit')) {
      return res.status(403).json({ error: 'Anda tidak memiliki izin mengunduh slip gaji ini.' });
    }

    const payslip = mapPayslipRow(row);
    const settings = getSettingsFromDb();
    const pdfBuf = await generatePayslipPdfBuffer(
      payslip,
      {
        nik: String(row.employee_nik),
        fullName: String(row.employee_name),
        division: String(row.division),
        position: String(row.position),
        email: String(row.employee_email),
      },
      settings,
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="slip-gaji-${payslip.slipNumber}.pdf"`,
    );
    return res.send(pdfBuf);
  });

  // --- SETTINGS & HOLIDAYS ---
  app.get('/api/settings', requireAuth, (_req, res) => {
    const db = getDb();
    const holidays = db
      .prepare('SELECT id, holiday_date, description FROM holidays ORDER BY holiday_date ASC')
      .all() as Array<{ id: number; holiday_date: string; description: string }>;
    return res.json({
      settings: getSettingsFromDb(),
      holidays: holidays.map((h) => ({
        id: h.id,
        holidayDate: h.holiday_date,
        description: h.description,
      })),
    });
  });

  app.put('/api/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      companyName: z.string().min(2).max(120),
      companyAddress: z.string().min(4).max(240),
      workStart: z.string().regex(/^\d{2}:\d{2}$/),
      workEnd: z.string().regex(/^\d{2}:\d{2}$/),
      lateToleranceMinutes: z.number().int().min(0).max(180),
      officeLat: z.number().min(-90).max(90),
      officeLng: z.number().min(-180).max(180),
      geofenceRadiusMeters: z.number().int().min(10).max(50000),
      divisionPhotoModes: z.record(z.string(), z.enum(['selfie', 'location', 'any'])),
      payrollMode: z.enum(['monthly', 'daily']),
      defaultWorkingDays: z.number().int().min(1).max(31),
      pph21Enabled: z.boolean(),
      bpjsEnabled: z.boolean(),
      overtimeMultiplier: z.number().min(1).max(5),
      lateDeductionPerMinute: z.number().int().min(0),
      bpjsKesRate: z.number().min(0).max(0.25),
      bpjsTkRate: z.number().min(0).max(0.25),
      applyPayrollModeToAllEmployees: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Pengaturan perusahaan tidak valid.' });
    }
    const d = parsed.data;
    const now = getJakartaNow();
    const db = getDb();
    db.prepare(
      `UPDATE company_settings SET
        company_name = ?, company_address = ?, work_start = ?, work_end = ?,
        late_tolerance_minutes = ?, office_lat = ?, office_lng = ?, geofence_radius_m = ?,
        division_photo_modes = ?, payroll_mode = ?, default_working_days = ?,
        pph21_enabled = ?, bpjs_enabled = ?, overtime_multiplier = ?,
        late_deduction_per_minute = ?, bpjs_kes_rate = ?, bpjs_tk_rate = ?,
        updated_at = ?
       WHERE id = 1`,
    ).run(
      d.companyName.trim(),
      d.companyAddress.trim(),
      d.workStart,
      d.workEnd,
      d.lateToleranceMinutes,
      d.officeLat,
      d.officeLng,
      d.geofenceRadiusMeters,
      JSON.stringify(d.divisionPhotoModes),
      d.payrollMode,
      d.defaultWorkingDays,
      d.pph21Enabled ? 1 : 0,
      d.bpjsEnabled ? 1 : 0,
      d.overtimeMultiplier,
      d.lateDeductionPerMinute,
      d.bpjsKesRate,
      d.bpjsTkRate,
      now.iso,
    );
    getCompanyRegistryDb().prepare(
      'UPDATE companies SET name = ?, updated_at = ? WHERE id = ?',
    ).run(d.companyName.trim(), now.iso, req.auth!.companyId);

    if (d.applyPayrollModeToAllEmployees) {
      db.prepare("UPDATE employees SET salary_type = ? WHERE is_active = 1 AND role = 'employee'").run(
        d.payrollMode,
      );
    }

    return res.json({ settings: getSettingsFromDb() });
  });

  app.post('/api/holidays', requireAuth, requireAdmin, (req, res) => {
    const schema = z.object({
      holidayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      description: z.string().min(2).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Tanggal dan keterangan hari libur tidak valid.' });
    }
    const db = getDb();
    try {
      const result = db
        .prepare('INSERT INTO holidays (holiday_date, description) VALUES (?, ?)')
        .run(parsed.data.holidayDate, parsed.data.description.trim());
      return res.status(201).json({
        holiday: {
          id: Number(result.lastInsertRowid),
          holidayDate: parsed.data.holidayDate,
          description: parsed.data.description.trim(),
        },
      });
    } catch {
      return res.status(409).json({ error: 'Tanggal hari libur tersebut sudah ada.' });
    }
  });

  app.delete('/api/holidays/:id', requireAuth, requireAdmin, (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM holidays WHERE id = ?').run(Number(req.params.id));
    return res.json({ ok: true });
  });

  // --- EMPLOYEE SHIFT SCHEDULES ---
  app.get('/api/shifts/today', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const now = getJakartaNow();
    const row = db.prepare(
      `SELECT * FROM employee_shift_schedules WHERE employee_id = ? AND work_date = ? LIMIT 1`,
    ).get(req.auth!.employeeId, now.date) as Record<string, unknown> | undefined;
    if (!row) return res.json({ schedule: null });
    return res.json({ schedule: {
      id: Number(row.id),
      employeeId: Number(row.employee_id),
      workDate: String(row.work_date),
      shiftType: Number(row.is_day_off) === 1 ? 'libur' : (String(row.shift_name).toLowerCase().includes('siang') ? 'siang' : 'pagi'),
      shiftName: String(row.shift_name),
      shiftStart: String(row.shift_start),
      shiftEnd: String(row.shift_end),
      isDayOff: Number(row.is_day_off) === 1,
      notes: row.notes ? String(row.notes) : null,
    } });
  });

  app.get('/api/shifts', requireAuth, requireAdmin, (req, res) => {
    const month = typeof req.query.month === 'string' ? req.query.month : '';
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'Periode jadwal tidak valid.' });
    }
    const rows = getDb().prepare(
      `SELECT s.*, e.full_name AS employee_name, e.nik AS employee_nik
       FROM employee_shift_schedules s
       JOIN employees e ON e.id = s.employee_id
       WHERE substr(s.work_date, 1, 7) = ?
       ORDER BY s.work_date ASC, e.full_name COLLATE NOCASE ASC`,
    ).all(month) as Array<Record<string, unknown>>;
    return res.json({ schedules: rows.map((row) => ({
      id: Number(row.id),
      employeeId: Number(row.employee_id),
      employeeName: String(row.employee_name),
      employeeNik: String(row.employee_nik),
      workDate: String(row.work_date),
      shiftType: Number(row.is_day_off) === 1 ? 'libur' : (String(row.shift_name).toLowerCase().includes('siang') ? 'siang' : 'pagi'),
      shiftName: String(row.shift_name),
      shiftStart: String(row.shift_start),
      shiftEnd: String(row.shift_end),
      isDayOff: Number(row.is_day_off) === 1,
      notes: row.notes ? String(row.notes) : null,
    })) });
  });

  app.post('/api/shifts', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      employeeId: z.number().int().positive(),
      workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      shiftType: z.enum(['pagi', 'siang', 'libur']),
      shiftStart: z.string().regex(/^\d{2}:\d{2}$/),
      shiftEnd: z.string().regex(/^\d{2}:\d{2}$/),
      notes: z.string().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Data jadwal shift tidak valid.' });
    const d = parsed.data;
    const db = getDb();
    const employee = db.prepare(
      `SELECT id, full_name, nik FROM employees WHERE id = ? AND is_active = 1 AND role = 'employee'`,
    ).get(d.employeeId) as { id: number; full_name: string; nik: string } | undefined;
    if (!employee) return res.status(404).json({ error: 'Karyawan aktif tidak ditemukan.' });
    const shiftName = d.shiftType === 'libur' ? 'Libur' : d.shiftType === 'pagi' ? 'Shift Pagi' : 'Shift Siang';
    const shiftStart = d.shiftType === 'libur' ? '00:00' : d.shiftStart;
    const shiftEnd = d.shiftType === 'libur' ? '00:00' : d.shiftEnd;
    const now = getJakartaNow();
    db.prepare(
      `INSERT INTO employee_shift_schedules
        (employee_id, work_date, shift_name, shift_start, shift_end, is_day_off, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(employee_id, work_date) DO UPDATE SET
        shift_name = excluded.shift_name,
        shift_start = excluded.shift_start,
        shift_end = excluded.shift_end,
        is_day_off = excluded.is_day_off,
        notes = excluded.notes,
        created_by = excluded.created_by,
        updated_at = excluded.updated_at`,
    ).run(employee.id, d.workDate, shiftName, shiftStart, shiftEnd, d.shiftType === 'libur' ? 1 : 0,
      d.notes.trim(), req.auth!.employeeId, now.iso, now.iso);
    const row = db.prepare(
      `SELECT id FROM employee_shift_schedules WHERE employee_id = ? AND work_date = ?`,
    ).get(employee.id, d.workDate) as { id: number };
    return res.status(200).json({ schedule: {
      id: Number(row.id), employeeId: employee.id, employeeName: employee.full_name,
      employeeNik: employee.nik, workDate: d.workDate, shiftType: d.shiftType,
      shiftName, shiftStart, shiftEnd, isDayOff: d.shiftType === 'libur',
      notes: d.notes.trim() || null,
    } });
  });

  app.delete('/api/shifts/:id', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'ID jadwal tidak valid.' });
    const result = getDb().prepare('DELETE FROM employee_shift_schedules WHERE id = ?').run(id);
    if (Number(result.changes) === 0) return res.status(404).json({ error: 'Jadwal tidak ditemukan.' });
    return res.json({ ok: true });
  });

  // --- NOTIFICATIONS ---
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM notifications WHERE employee_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(req.auth!.employeeId) as Array<Record<string, unknown>>;
    const notifications: NotificationRecord[] = rows.map((r) => ({
      id: Number(r.id),
      employeeId: Number(r.employee_id),
      title: String(r.title),
      message: String(r.message),
      isRead: Number(r.is_read) === 1,
      createdAt: String(r.created_at),
    }));
    return res.json({ notifications });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND employee_id = ?').run(
      Number(req.params.id),
      req.auth!.employeeId,
    );
    return res.json({ ok: true });
  });

  // --- VITE / STATIC SERVING ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        return res.sendFile(indexHtml);
      }
      return res.status(404).send('Build belum tersedia.');
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tangcity Mall attendance server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
