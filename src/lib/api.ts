import type {
  AttendanceRecord,
  CompanySettings,
  DashboardSummary,
  EmployeeProfile,
  HolidayRecord,
  ShiftScheduleRecord,
  ShiftType,
  LeaveRequestRecord,
  NotificationRecord,
  PayslipRecord,
  PhotoMode,
  RequiredPhotoMode,
  SalaryType,
  UserRole,
} from '../shared/types';

// Simpan token autentikasi hanya di memori JavaScript (tidak pernah di localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errMsg = `Permintaan gagal (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) errMsg = data.error;
    } catch {
      // Gunakan fallback status
    }
    throw new Error(errMsg);
  }

  return res.json() as Promise<T>;
}

export interface AuthSessionResponse {
  token: string;
  user: EmployeeProfile;
  settings: CompanySettings;
  effectivePhotoMode: RequiredPhotoMode;
  company?: { id: number; name: string; slug: string };
}

export async function loginWithCredentials(
  identifier: string,
  password: string,
  companySlug = 'tangcity-mall',
): Promise<AuthSessionResponse> {
  const data = await apiRequest<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password, companySlug }),
  });
  setAuthToken(data.token);
  return data;
}

export async function loginWithFirebaseToken(
  idToken: string,
  companySlug = 'tangcity-mall',
): Promise<AuthSessionResponse> {
  const data = await apiRequest<AuthSessionResponse>('/api/auth/firebase', {
    method: 'POST',
    body: JSON.stringify({ idToken, companySlug }),
  });
  setAuthToken(data.token);
  return data;
}

export async function registerCompany(input: {
  companyName: string;
  ownerName: string;
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const data = await apiRequest<AuthSessionResponse>('/api/auth/register-company', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setAuthToken(data.token);
  return data;
}

export async function fetchMe(): Promise<{
  user: EmployeeProfile;
  settings: CompanySettings;
  effectivePhotoMode: RequiredPhotoMode;
  unreadNotifications: number;
}> {
  return apiRequest('/api/auth/me');
}

export async function acceptPrivacyConsent(): Promise<{ consentAcceptedAt: string }> {
  return apiRequest('/api/auth/consent', { method: 'POST', body: '{}' });
}

export async function fetchTodayAttendance(): Promise<{
  serverDate: string;
  serverTimeHHMM: string;
  serverIso: string;
  todayRecord: AttendanceRecord | null;
  effectivePhotoMode: RequiredPhotoMode;
  holiday: { date: string; description: string } | null;
  shiftSchedule: {
    id: number;
    shiftName: string;
    shiftStart: string;
    shiftEnd: string;
    isDayOff: boolean;
    notes: string | null;
  } | null;
  settings: CompanySettings;
}> {
  return apiRequest('/api/attendance/today');
}

export async function submitClockAction(
  type: 'check-in' | 'check-out',
  payload: {
    photoDataUrl: string;
    photoMode: PhotoMode;
    latitude: number;
    longitude: number;
    deviceInfo?: string;
  },
): Promise<{
  record: AttendanceRecord;
  geofence: { distanceMeters: number; withinRadius: boolean };
  serverTimeHHMM: string;
}> {
  return apiRequest(`/api/attendance/${type}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAttendanceRecords(params: {
  date?: string;
  month?: string;
  division?: string;
  verificationStatus?: string;
  search?: string;
  employeeId?: number;
} = {}): Promise<{ records: AttendanceRecord[] }> {
  const qs = new URLSearchParams();
  if (params.date) qs.set('date', params.date);
  if (params.month) qs.set('month', params.month);
  if (params.division) qs.set('division', params.division);
  if (params.verificationStatus) qs.set('verificationStatus', params.verificationStatus);
  if (params.search) qs.set('search', params.search);
  if (params.employeeId) qs.set('employeeId', String(params.employeeId));
  const query = qs.toString();
  return apiRequest(`/api/attendance${query ? `?${query}` : ''}`);
}

export async function deleteAttendanceRecord(id: number): Promise<{ ok: boolean; id: number }> {
  return apiRequest(`/api/attendance/${id}`, { method: 'DELETE' });
}

export async function verifyAttendanceRecord(
  id: number,
  verificationStatus: 'Disetujui' | 'Ditolak',
  verificationNote?: string,
): Promise<{ record: AttendanceRecord }> {
  return apiRequest(`/api/attendance/${id}/verify`, {
    method: 'PATCH',
    body: JSON.stringify({ verificationStatus, verificationNote }),
  });
}

export async function fetchLeaveRequests(): Promise<{ leaves: LeaveRequestRecord[] }> {
  return apiRequest('/api/leaves');
}

export async function submitLeaveRequest(payload: {
  leaveType: 'Izin' | 'Sakit' | 'Cuti';
  startDate: string;
  endDate: string;
  reason: string;
  attachmentDataUrl?: string;
  attachmentName?: string;
}): Promise<{ leave: LeaveRequestRecord }> {
  return apiRequest('/api/leaves', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteLeaveRequest(id: number): Promise<{ ok: boolean; id: number }> {
  return apiRequest(`/api/leaves/${id}`, { method: 'DELETE' });
}

export async function reviewLeaveRequest(
  id: number,
  status: 'Disetujui' | 'Ditolak',
  reviewNote?: string,
): Promise<{ leave: LeaveRequestRecord }> {
  return apiRequest(`/api/leaves/${id}/review`, {
    method: 'PATCH',
    body: JSON.stringify({ status, reviewNote }),
  });
}

export async function fetchAdminDashboard(): Promise<DashboardSummary> {
  return apiRequest('/api/admin/dashboard');
}

export async function fetchEmployees(): Promise<{ employees: EmployeeProfile[] }> {
  return apiRequest('/api/employees');
}

export async function saveEmployee(
  id: number | null,
  payload: {
    nik: string;
    fullName: string;
    email: string;
    password?: string;
    role: UserRole;
    division: string;
    position: string;
    shiftName: string;
    shiftStart: string;
    shiftEnd: string;
    requiredPhotoMode: RequiredPhotoMode;
    salaryType: SalaryType;
    baseSalary: number;
    dailySalary: number;
    allowanceTransport: number;
    allowanceMeal: number;
    allowancePosition: number;
  },
): Promise<{ employee: EmployeeProfile }> {
  if (id === null) {
    return apiRequest('/api/employees', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  return apiRequest(`/api/employees/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deactivateEmployee(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`/api/employees/${id}`, { method: 'DELETE' });
}

export interface EmployeeDeletionImpact {
  employee: {
    id: number;
    nik: string;
    fullName: string;
    email: string;
    role: UserRole;
  };
  attendanceCount: number;
  leaveCount: number;
  payslipCount: number;
  publishedPayslipCount: number;
  draftPayslipCount: number;
  notificationCount: number;
  reviewedLeaveCount: number;
  fileCount: number;
}

export async function fetchEmployeeDeletionImpact(
  id: number,
): Promise<{ impact: EmployeeDeletionImpact; isSelf: boolean }> {
  return apiRequest(`/api/employees/${id}/deletion-impact`);
}

export async function deleteEmployeePermanently(
  id: number,
  confirmNik: string,
): Promise<{ ok: boolean; result: EmployeeDeletionImpact & { filesRemoved: number } }> {
  return apiRequest(`/api/employees/${id}/permanent`, {
    method: 'DELETE',
    body: JSON.stringify({ confirmNik }),
  });
}

export async function fetchPayslips(period?: string): Promise<{ payslips: PayslipRecord[] }> {
  const qs = period ? `?period=${encodeURIComponent(period)}` : '';
  return apiRequest(`/api/payslips${qs}`);
}

export async function generateMonthlyPayslips(
  period: string,
  workingDays = 22,
  recalculateDrafts = false,
): Promise<{ generatedCount: number; updatedDraftCount: number; period: string }> {
  return apiRequest('/api/payslips/generate', {
    method: 'POST',
    body: JSON.stringify({ period, workingDays, recalculateDrafts }),
  });
}

export async function updatePayslipComponents(
  id: number,
  payload: {
    salaryType?: SalaryType;
    dailySalary?: number;
    pph21Applied?: boolean;
    presentDays?: number;
    baseSalary: number;
    allowanceTransport: number;
    allowanceMeal: number;
    allowancePosition: number;
    overtimePay: number;
    bonus: number;
    deductionLate: number;
    deductionAlpha: number;
    deductionBpjsKes: number;
    deductionBpjsTk: number;
    deductionPph21: number;
    deductionKasbon: number;
    notes?: string | null;
  },
): Promise<{ payslip: PayslipRecord }> {
  return apiRequest(`/api/payslips/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deletePayslipRecord(
  id: number,
  confirmSlipNumber: string,
): Promise<{ ok: boolean; id: number; archivedInAudit: boolean }> {
  return apiRequest(`/api/payslips/${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ confirmSlipNumber }),
  });
}

export async function publishPayslip(id: number): Promise<{ payslip: PayslipRecord }> {
  return apiRequest(`/api/payslips/${id}/publish`, {
    method: 'POST',
    body: '{}',
  });
}

export async function downloadAuthenticatedBlob(
  url: string,
  fallbackFilename: string,
): Promise<void> {
  const headers = new Headers();
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error('Gagal mengunduh berkas. Pastikan Anda memiliki akses.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function fetchSettingsAndHolidays(): Promise<{
  settings: CompanySettings;
  holidays: HolidayRecord[];
}> {
  return apiRequest('/api/settings');
}

export async function updateCompanySettings(
  payload: Omit<CompanySettings, 'updatedAt'> & {
    applyPayrollModeToAllEmployees?: boolean;
  },
): Promise<{ settings: CompanySettings }> {
  return apiRequest('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function addHoliday(
  holidayDate: string,
  description: string,
): Promise<{ holiday: HolidayRecord }> {
  return apiRequest('/api/holidays', {
    method: 'POST',
    body: JSON.stringify({ holidayDate, description }),
  });
}

export async function deleteHoliday(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`/api/holidays/${id}`, { method: 'DELETE' });
}

export async function fetchShiftSchedules(month: string): Promise<{
  schedules: ShiftScheduleRecord[];
}> {
  return apiRequest(`/api/shifts?month=${encodeURIComponent(month)}`);
}

export async function saveShiftSchedule(payload: {
  employeeId: number;
  workDate: string;
  shiftType: ShiftType;
  shiftStart: string;
  shiftEnd: string;
  notes?: string;
}): Promise<{ schedule: ShiftScheduleRecord }> {
  return apiRequest('/api/shifts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteShiftSchedule(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`/api/shifts/${id}`, { method: 'DELETE' });
}

export async function fetchNotifications(): Promise<{
  notifications: NotificationRecord[];
}> {
  return apiRequest('/api/notifications');
}

export async function markNotificationRead(id: number): Promise<{ ok: boolean }> {
  return apiRequest(`/api/notifications/${id}/read`, {
    method: 'PATCH',
    body: '{}',
  });
}


export interface SuperAdminCompany {
  id: number;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'pending';
  createdAt: string;
  updatedAt: string;
  employeeCount: number;
  activeEmployeeCount: number;
}

export interface SuperAdminOverview {
  stats: {
    totalCompanies: number;
    activeCompanies: number;
    suspendedCompanies: number;
    pendingCompanies: number;
    totalEmployees: number;
    activeEmployees: number;
  };
  companies: SuperAdminCompany[];
}

export async function loginSuperAdmin(email: string, password: string): Promise<void> {
  const data = await apiRequest<{ token: string }>('/api/super-admin/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setAuthToken(data.token);
}

export async function fetchSuperAdminOverview(): Promise<SuperAdminOverview> {
  return apiRequest('/api/super-admin/overview');
}

export async function setSuperAdminCompanyStatus(
  companyId: number,
  status: 'active' | 'suspended',
): Promise<void> {
  await apiRequest(`/api/super-admin/companies/${companyId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
