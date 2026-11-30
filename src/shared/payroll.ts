export interface GeofenceResult {
  distanceMeters: number;
  withinRadius: boolean;
}

export interface CheckInClassification {
  status: 'Hadir' | 'Terlambat';
  lateMinutes: number;
}

export interface PayslipCalculationInput {
  baseSalary: number;
  salaryType?: 'monthly' | 'daily';
  dailySalary?: number;
  allowanceTransport: number;
  allowanceMeal: number;
  allowancePosition: number;
  workingDays: number;
  presentDays: number;
  lateMinutes: number;
  alphaDays: number;
  overtimeHours: number;
  bonus?: number;
  kasbon?: number;
  lateDeductionPerMinute?: number;
  bpjsKesRate?: number;
  bpjsTkRate?: number;
  pph21Enabled?: boolean;
  bpjsEnabled?: boolean;
  overtimeMultiplier?: number;
}

export interface PayslipCalculationResult {
  effectiveBaseSalary: number;
  effectiveDailySalary: number;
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
}

const EARTH_RADIUS_M = 6371000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_M * c);
}

export function evaluateGeofence(
  lat: number,
  lng: number,
  officeLat: number,
  officeLng: number,
  radiusMeters: number,
): GeofenceResult {
  const distanceMeters = calculateHaversineMeters(lat, lng, officeLat, officeLng);
  return {
    distanceMeters,
    withinRadius: distanceMeters <= radiusMeters,
  };
}

export function parseHHMMToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Format jam tidak valid: ${hhmm}`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new Error(`Nilai jam di luar rentang: ${hhmm}`);
  }
  return hours * 60 + minutes;
}

export function classifyCheckInStatus(
  checkInHHMM: string,
  shiftStartHHMM: string,
  toleranceMinutes: number,
): CheckInClassification {
  const actual = parseHHMMToMinutes(checkInHHMM);
  const start = parseHHMMToMinutes(shiftStartHHMM);
  const diff = actual - start;
  if (diff <= toleranceMinutes) {
    return { status: 'Hadir', lateMinutes: 0 };
  }
  return { status: 'Terlambat', lateMinutes: diff };
}

export function calculateOvertimeMinutes(
  checkOutHHMM: string,
  shiftEndHHMM: string,
): number {
  const actual = parseHHMMToMinutes(checkOutHHMM);
  const end = parseHHMMToMinutes(shiftEndHHMM);
  return actual > end ? actual - end : 0;
}

/**
 * Menghitung PPh21 bulanan sederhana (pendekatan TER / tarif efektif rata-rata
 * untuk penghasilan bruto di atas PTKP bulanan Rp 4.500.000).
 */
export function calculateSimpleMonthlyPph21(grossMonthlyIncome: number): number {
  if (grossMonthlyIncome <= 5400000) return 0;
  if (grossMonthlyIncome <= 7500000) return Math.round(grossMonthlyIncome * 0.0125);
  if (grossMonthlyIncome <= 10500000) return Math.round(grossMonthlyIncome * 0.025);
  if (grossMonthlyIncome <= 15000000) return Math.round(grossMonthlyIncome * 0.05);
  if (grossMonthlyIncome <= 25000000) return Math.round(grossMonthlyIncome * 0.08);
  return Math.round(grossMonthlyIncome * 0.12);
}

export function deriveDailySalary(baseSalary: number, workingDays = 22): number {
  const days = Math.max(1, workingDays);
  return Math.max(0, Math.round(baseSalary / days));
}

export function deriveMonthlySalary(dailySalary: number, workingDays = 22): number {
  const days = Math.max(1, workingDays);
  return Math.max(0, Math.round(dailySalary * days));
}

export function calculatePayslip(
  input: PayslipCalculationInput,
): PayslipCalculationResult {
  const workingDays = Math.max(1, input.workingDays);
  const salaryType = input.salaryType ?? 'monthly';
  const lateRate = input.lateDeductionPerMinute ?? 1500;
  const bpjsKesRate = input.bpjsKesRate ?? 0.01;
  const bpjsTkRate = input.bpjsTkRate ?? 0.02;
  const pph21Enabled = input.pph21Enabled ?? true;
  const bpjsEnabled = input.bpjsEnabled ?? true;
  const overtimeMultiplier = input.overtimeMultiplier ?? 1.5;

  const hasExplicitDaily = typeof input.dailySalary === 'number' && input.dailySalary > 0;
  const effectiveDailySalary = hasExplicitDaily
    ? Math.round(input.dailySalary!)
    : Math.round(input.baseSalary / workingDays);

  const effectiveBaseSalary =
    salaryType === 'daily'
      ? Math.max(0, effectiveDailySalary * Math.max(0, input.presentDays))
      : Math.max(0, Math.round(input.baseSalary));

  const hourlyBasis =
    salaryType === 'daily' ? effectiveDailySalary * workingDays : effectiveBaseSalary;
  const hourlyRate = hourlyBasis / 173;
  const overtimePay = Math.round(
    Math.max(0, input.overtimeHours) * hourlyRate * overtimeMultiplier,
  );
  const bonus = Math.max(0, Math.round(input.bonus ?? 0));

  const totalEarnings =
    effectiveBaseSalary +
    Math.round(input.allowanceTransport) +
    Math.round(input.allowanceMeal) +
    Math.round(input.allowancePosition) +
    overtimePay +
    bonus;

  const deductionLate = Math.max(0, Math.round(input.lateMinutes * lateRate));
  const alphaDailyRate = hasExplicitDaily
    ? input.dailySalary!
    : input.baseSalary / workingDays;
  const deductionAlpha =
    salaryType === 'daily'
      ? 0
      : Math.max(0, Math.round(Math.max(0, input.alphaDays) * alphaDailyRate));
  const deductionBpjsKes = bpjsEnabled
    ? Math.round(effectiveBaseSalary * bpjsKesRate)
    : 0;
  const deductionBpjsTk = bpjsEnabled
    ? Math.round(effectiveBaseSalary * bpjsTkRate)
    : 0;
  const deductionPph21 = pph21Enabled
    ? calculateSimpleMonthlyPph21(totalEarnings)
    : 0;
  const deductionKasbon = Math.max(0, Math.round(input.kasbon ?? 0));

  const totalDeductions =
    deductionLate +
    deductionAlpha +
    deductionBpjsKes +
    deductionBpjsTk +
    deductionPph21 +
    deductionKasbon;

  const netSalary = Math.max(0, totalEarnings - totalDeductions);

  return {
    effectiveBaseSalary,
    effectiveDailySalary,
    overtimePay,
    bonus,
    deductionLate,
    deductionAlpha,
    deductionBpjsKes,
    deductionBpjsTk,
    deductionPph21,
    deductionKasbon,
    totalEarnings,
    totalDeductions,
    netSalary,
  };
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function generateSlipNumber(
  employeeNik: string,
  period: string,
  sequenceId: number,
): string {
  const cleanPeriod = period.replace('-', '');
  const cleanNik = employeeNik.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const seq = String(sequenceId).padStart(4, '0');
  return `SLP-${cleanPeriod}-${cleanNik}-${seq}`;
}
