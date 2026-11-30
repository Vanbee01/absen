import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHaversineMeters,
  evaluateGeofence,
  classifyCheckInStatus,
  calculateOvertimeMinutes,
  calculatePayslip,
  generateSlipNumber,
} from './payroll';

test('calculateHaversineMeters returns 0 for identical coordinates', () => {
  assert.equal(calculateHaversineMeters(-6.2241, 106.8095, -6.2241, 106.8095), 0);
});

test('evaluateGeofence detects inside and outside radius accurately', () => {
  const inside = evaluateGeofence(-6.2245, 106.8098, -6.2241, 106.8095, 250);
  assert.equal(inside.withinRadius, true);
  assert.ok(inside.distanceMeters < 100);

  const outside = evaluateGeofence(-6.245, 106.835, -6.2241, 106.8095, 250);
  assert.equal(outside.withinRadius, false);
  assert.ok(outside.distanceMeters > 250);
});

test('classifyCheckInStatus respects late tolerance threshold', () => {
  const onTime = classifyCheckInStatus('08:14', '08:00', 15);
  assert.deepEqual(onTime, { status: 'Hadir', lateMinutes: 0 });

  const exactLimit = classifyCheckInStatus('08:15', '08:00', 15);
  assert.deepEqual(exactLimit, { status: 'Hadir', lateMinutes: 0 });

  const late = classifyCheckInStatus('08:25', '08:00', 15);
  assert.deepEqual(late, { status: 'Terlambat', lateMinutes: 25 });
});

test('calculateOvertimeMinutes computes post-shift minutes correctly', () => {
  assert.equal(calculateOvertimeMinutes('16:55', '17:00'), 0);
  assert.equal(calculateOvertimeMinutes('18:30', '17:00'), 90);
});

test('calculatePayslip computes earnings, deductions, and net salary cleanly', () => {
  const result = calculatePayslip({
    baseSalary: 6000000,
    allowanceTransport: 500000,
    allowanceMeal: 600000,
    allowancePosition: 400000,
    workingDays: 22,
    presentDays: 20,
    lateMinutes: 20,
    alphaDays: 1,
    overtimeHours: 4,
    bonus: 250000,
    kasbon: 100000,
  });

  // overtimePay = round(4 * (6000000 / 173) * 1.5) = 208092
  assert.equal(result.overtimePay, 208092);
  assert.equal(result.totalEarnings, 7958092);
  assert.equal(result.deductionLate, 30000);
  assert.equal(result.deductionAlpha, 272727);
  assert.equal(result.deductionBpjsKes, 60000);
  assert.equal(result.deductionBpjsTk, 120000);
  assert.equal(result.deductionKasbon, 100000);
  assert.equal(result.netSalary, result.totalEarnings - result.totalDeductions);
  assert.ok(result.netSalary > 0);
});

test('generateSlipNumber formats deterministic identifier', () => {
  assert.equal(generateSlipNumber('EMP-101', '2026-11', 7), 'SLP-202611-EMP101-0007');
});

test('calculatePayslip supports disabling PPh21 and BPJS deductions', () => {
  const withTax = calculatePayslip({
    baseSalary: 8000000,
    allowanceTransport: 500000,
    allowanceMeal: 500000,
    allowancePosition: 0,
    workingDays: 22,
    presentDays: 22,
    lateMinutes: 0,
    alphaDays: 0,
    overtimeHours: 0,
    pph21Enabled: true,
    bpjsEnabled: true,
  });
  assert.ok(withTax.deductionPph21 > 0);
  assert.ok(withTax.deductionBpjsKes > 0);

  const withoutTaxOrBpjs = calculatePayslip({
    baseSalary: 8000000,
    allowanceTransport: 500000,
    allowanceMeal: 500000,
    allowancePosition: 0,
    workingDays: 22,
    presentDays: 22,
    lateMinutes: 0,
    alphaDays: 0,
    overtimeHours: 0,
    pph21Enabled: false,
    bpjsEnabled: false,
  });
  assert.equal(withoutTaxOrBpjs.deductionPph21, 0);
  assert.equal(withoutTaxOrBpjs.deductionBpjsKes, 0);
  assert.equal(withoutTaxOrBpjs.deductionBpjsTk, 0);
  assert.equal(withoutTaxOrBpjs.netSalary, 9000000);
});

test('calculatePayslip computes daily salary mode and custom daily alpha deduction', () => {
  const dailyMode = calculatePayslip({
    baseSalary: 0,
    salaryType: 'daily',
    dailySalary: 300000,
    allowanceTransport: 400000,
    allowanceMeal: 400000,
    allowancePosition: 0,
    workingDays: 22,
    presentDays: 18,
    lateMinutes: 0,
    alphaDays: 4,
    overtimeHours: 0,
    pph21Enabled: false,
  });
  assert.equal(dailyMode.effectiveDailySalary, 300000);
  assert.equal(dailyMode.effectiveBaseSalary, 5400000);
  assert.equal(dailyMode.deductionAlpha, 0);
  assert.equal(dailyMode.totalEarnings, 6200000);

  const monthlyCustomDailyAlpha = calculatePayslip({
    baseSalary: 6600000,
    salaryType: 'monthly',
    dailySalary: 350000,
    allowanceTransport: 0,
    allowanceMeal: 0,
    allowancePosition: 0,
    workingDays: 22,
    presentDays: 20,
    lateMinutes: 0,
    alphaDays: 2,
    overtimeHours: 0,
    pph21Enabled: false,
    bpjsEnabled: false,
  });
  assert.equal(monthlyCustomDailyAlpha.deductionAlpha, 700000);
  assert.equal(monthlyCustomDailyAlpha.netSalary, 5900000);
});

