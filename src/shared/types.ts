export type UserRole = 'admin' | 'employee';

export type PhotoMode = 'selfie' | 'location';
export type RequiredPhotoMode = PhotoMode | 'any';

export type AttendanceStatus =
  | 'Hadir'
  | 'Terlambat'
  | 'Izin'
  | 'Sakit'
  | 'Cuti'
  | 'Alpha';

export type VerificationStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';
export type LeaveType = 'Izin' | 'Sakit' | 'Cuti';
export type PayslipStatus = 'Draft' | 'Terbit';
export type SalaryType = 'monthly' | 'daily';

export interface EmployeeProfile {
  id: number;
  uid: string;
  nik: string;
  fullName: string;
  email: string;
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
  consentAcceptedAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface AttendanceRecord {
  id: number;
  employeeId: number;
  employeeName?: string;
  employeeNik?: string;
  division?: string;
  workDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: AttendanceStatus;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  photoMode: PhotoMode | null;
  checkInPhotoUrl: string | null;
  checkOutPhotoUrl: string | null;
  checkInLat: number | null;
  checkInLng: number | null;
  checkInDistanceM: number | null;
  checkOutLat: number | null;
  checkOutLng: number | null;
  checkOutDistanceM: number | null;
  deviceInfo: string | null;
  lateMinutes: number;
  overtimeMinutes: number;
  createdAt: string;
}

export interface LeaveRequestRecord {
  id: number;
  employeeId: number;
  employeeName?: string;
  employeeNik?: string;
  division?: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  status: VerificationStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface PayslipRecord {
  id: number;
  employeeId: number;
  employeeName?: string;
  employeeNik?: string;
  division?: string;
  position?: string;
  slipNumber: string;
  period: string;
  status: PayslipStatus;
  salaryType: SalaryType;
  dailySalary: number;
  pph21Applied: boolean;
  workingDays: number;
  presentDays: number;
  lateDays: number;
  lateMinutes: number;
  alphaDays: number;
  overtimeHours: number;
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
  totalEarnings: number;
  totalDeductions: number;
  netSalary: number;
  notes: string | null;
  publishedAt: string | null;
  createdAt: string;
}

export interface HolidayRecord {
  id: number;
  holidayDate: string;
  description: string;
}

export type ShiftType = 'pagi' | 'siang' | 'libur';

export interface ShiftScheduleRecord {
  id: number;
  employeeId: number;
  employeeName?: string;
  employeeNik?: string;
  workDate: string;
  shiftType: ShiftType;
  shiftName: string;
  shiftStart: string;
  shiftEnd: string;
  isDayOff: boolean;
  notes: string | null;
}

export interface CompanySettings {
  companyName: string;
  companyAddress: string;
  workStart: string;
  workEnd: string;
  lateToleranceMinutes: number;
  officeLat: number;
  officeLng: number;
  geofenceRadiusMeters: number;
  divisionPhotoModes: Record<string, RequiredPhotoMode>;
  payrollMode: SalaryType;
  defaultWorkingDays: number;
  pph21Enabled: boolean;
  bpjsEnabled: boolean;
  overtimeMultiplier: number;
  lateDeductionPerMinute: number;
  bpjsKesRate: number;
  bpjsTkRate: number;
  updatedAt: string;
}

export interface NotificationRecord {
  id: number;
  employeeId: number;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface DashboardSummary {
  todayDate: string;
  totalEmployees: number;
  presentCount: number;
  lateCount: number;
  leaveCount: number;
  notCheckedInCount: number;
  pendingVerifications: number;
  pendingLeaves: number;
  weeklySeries: Array<{
    date: string;
    label: string;
    hadir: number;
    terlambat: number;
    izin: number;
    alpha: number;
  }>;
}
