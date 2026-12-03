import {
  CalendarCheck,
  CalendarDays,
  Check,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  UserX,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  addHoliday,
  deactivateEmployee,
  deleteAttendanceRecord,
  deleteHoliday,
  deleteLeaveRequest,
  deletePayslipRecord,
  downloadAuthenticatedBlob,
  fetchAdminDashboard,
  fetchAttendanceRecords,
  fetchEmployees,
  fetchLeaveRequests,
  fetchPayslips,
  fetchSettingsAndHolidays,
  generateMonthlyPayslips,
  publishPayslip,
  reviewLeaveRequest,
  saveEmployee,
  updateCompanySettings,
  updatePayslipComponents,
  verifyAttendanceRecord,
} from '../lib/api';
import {
  calculateSimpleMonthlyPph21,
  deriveDailySalary,
  deriveMonthlySalary,
  formatRupiah,
} from '../shared/payroll';
import type {
  AttendanceRecord,
  CompanySettings,
  DashboardSummary,
  EmployeeProfile,
  HolidayRecord,
  LeaveRequestRecord,
  PayslipRecord,
  RequiredPhotoMode,
  SalaryType,
  UserRole,
} from '../shared/types';
import { DeleteEmployeeDialog } from './DeleteEmployeeDialog';
import { PayrollSettingsPanel } from './PayrollSettingsPanel';
import { PayslipModal } from './PayslipModal';
import { StatusLabel } from './StatusLabel';
import { ShiftSchedulePanel } from './ShiftSchedulePanel';

type AdminTab =
  | 'dashboard'
  | 'karyawan'
  | 'monitoring'
  | 'izin'
  | 'penggajian'
  | 'jadwal'
  | 'pengaturan';

interface AdminWorkspaceProps {
  user: EmployeeProfile;
  initialSettings: CompanySettings;
  companySlug: string;
  onSettingsUpdated: (settings: CompanySettings) => void;
  onLogout: () => void;
}

export function AdminWorkspace({
  user,
  initialSettings,
  companySlug,
  onSettingsUpdated,
  onLogout,
}: AdminWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const companyInitials =
    initialSettings.companyName.trim().toLowerCase() === 'tangcity mall'
      ? 'TC'
      : initialSettings.companyName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'HR';

  // Dashboard
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [dashLoading, setDashLoading] = useState(true);

  // Employees
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [empSearch, setEmpSearch] = useState('');
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeProfile | null>(null);
  const [empForm, setEmpForm] = useState({
    nik: '',
    fullName: '',
    email: '',
    password: '',
    role: 'employee' as UserRole,
    division: 'Operasional Lapangan',
    position: 'Staf',
    shiftName: 'Reguler Pagi',
    shiftStart: '08:00',
    shiftEnd: '17:00',
    requiredPhotoMode: 'any' as RequiredPhotoMode,
    salaryType: 'monthly' as SalaryType,
    baseSalary: 6000000,
    dailySalary: deriveDailySalary(6000000, 22),
    allowanceTransport: 500000,
    allowanceMeal: 600000,
    allowancePosition: 300000,
  });
  const [empError, setEmpError] = useState<string | null>(null);
  const [deletingEmp, setDeletingEmp] = useState<EmployeeProfile | null>(null);
  const [empBanner, setEmpBanner] = useState<string | null>(null);

  // Monitoring
  const [attRecords, setAttRecords] = useState<AttendanceRecord[]>([]);
  const [attLoading, setAttLoading] = useState(false);
  const [attFilterDate, setAttFilterDate] = useState('');
  const [attFilterDivision, setAttFilterDivision] = useState('');
  const [attFilterVerif, setAttFilterVerif] = useState('');
  const [attSearch, setAttSearch] = useState('');
  const [reviewingAtt, setReviewingAtt] = useState<AttendanceRecord | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  // Leaves
  const [leaves, setLeaves] = useState<LeaveRequestRecord[]>([]);
  const [leavesLoading, setLeavesLoading] = useState(false);

  // Payroll
  const [payrollPeriod, setPayrollPeriod] = useState(
    new Date().toISOString().slice(0, 7),
  );
  const [payrollWorkingDays, setPayrollWorkingDays] = useState(
    initialSettings.defaultWorkingDays || 22,
  );
  const [payrollConfigModalOpen, setPayrollConfigModalOpen] = useState(false);
  const [payslips, setPayslips] = useState<PayslipRecord[]>([]);
  const [payrollLoading, setPayrollLoading] = useState(false);
  const [payrollBanner, setPayrollBanner] = useState<string | null>(null);
  const [editingSlip, setEditingSlip] = useState<PayslipRecord | null>(null);
  const [previewSlip, setPreviewSlip] = useState<PayslipRecord | null>(null);

  // Settings
  const [settingsForm, setSettingsForm] = useState<CompanySettings>(initialSettings);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayDesc, setNewHolidayDesc] = useState('');
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setDashLoading(true);
    try {
      const res = await fetchAdminDashboard();
      setSummary(res);
    } finally {
      setDashLoading(false);
    }
  }, []);

  const loadEmployees = useCallback(async () => {
    const res = await fetchEmployees();
    setEmployees(res.employees);
  }, []);

  const loadMonitoring = useCallback(async () => {
    setAttLoading(true);
    try {
      const res = await fetchAttendanceRecords({
        date: attFilterDate || undefined,
        division: attFilterDivision || undefined,
        verificationStatus: attFilterVerif || undefined,
        search: attSearch || undefined,
      });
      setAttRecords(res.records);
    } finally {
      setAttLoading(false);
    }
  }, [attFilterDate, attFilterDivision, attFilterVerif, attSearch]);

  const loadLeaves = useCallback(async () => {
    setLeavesLoading(true);
    try {
      const res = await fetchLeaveRequests();
      setLeaves(res.leaves);
    } finally {
      setLeavesLoading(false);
    }
  }, []);

  const loadPayslips = useCallback(async () => {
    setPayrollLoading(true);
    try {
      const res = await fetchPayslips(payrollPeriod);
      setPayslips(res.payslips);
    } finally {
      setPayrollLoading(false);
    }
  }, [payrollPeriod]);

  const loadSettings = useCallback(async () => {
    const res = await fetchSettingsAndHolidays();
    setSettingsForm(res.settings);
    setHolidays(res.holidays);
  }, []);

  useEffect(() => {
    loadDashboard();
    loadEmployees();
  }, [loadDashboard, loadEmployees]);

  useEffect(() => {
    if (activeTab === 'dashboard') loadDashboard();
    else if (activeTab === 'karyawan') loadEmployees();
    else if (activeTab === 'monitoring') loadMonitoring();
    else if (activeTab === 'izin') loadLeaves();
    else if (activeTab === 'penggajian') loadPayslips();
    else if (activeTab === 'pengaturan') loadSettings();
  }, [
    activeTab,
    loadDashboard,
    loadEmployees,
    loadMonitoring,
    loadLeaves,
    loadPayslips,
    loadSettings,
  ]);

  function openNewEmployeeModal() {
    setEditingEmp(null);
    setEmpError(null);
    setEmpForm({
      nik: `EMP-${Math.floor(200 + Math.random() * 700)}`,
      fullName: '',
      email: '',
      password: '',
      role: 'employee',
      division: 'Operasional Lapangan',
      position: 'Staf',
      shiftName: 'Reguler Pagi',
      shiftStart: settingsForm.workStart,
      shiftEnd: settingsForm.workEnd,
      requiredPhotoMode: 'any',
      salaryType: settingsForm.payrollMode,
      baseSalary: 6000000,
      dailySalary: deriveDailySalary(6000000, settingsForm.defaultWorkingDays),
      allowanceTransport: 500000,
      allowanceMeal: 600000,
      allowancePosition: 300000,
    });
    setEmpModalOpen(true);
  }

  function openEditEmployeeModal(emp: EmployeeProfile) {
    setEditingEmp(emp);
    setEmpError(null);
    setEmpForm({
      nik: emp.nik,
      fullName: emp.fullName,
      email: emp.email,
      password: '',
      role: emp.role,
      division: emp.division,
      position: emp.position,
      shiftName: emp.shiftName,
      shiftStart: emp.shiftStart,
      shiftEnd: emp.shiftEnd,
      requiredPhotoMode: emp.requiredPhotoMode,
      salaryType: emp.salaryType,
      baseSalary: emp.baseSalary,
      dailySalary: emp.dailySalary,
      allowanceTransport: emp.allowanceTransport,
      allowanceMeal: emp.allowanceMeal,
      allowancePosition: emp.allowancePosition,
    });
    setEmpModalOpen(true);
  }

  async function handleSaveEmployee(e: FormEvent) {
    e.preventDefault();
    setEmpError(null);
    try {
      await saveEmployee(editingEmp ? editingEmp.id : null, {
        ...empForm,
        password: empForm.password || undefined,
      });
      setEmpModalOpen(false);
      await loadEmployees();
      await loadDashboard();
    } catch (err) {
      setEmpError(err instanceof Error ? err.message : 'Gagal menyimpan data karyawan.');
    }
  }

  async function handleDeleteAttendance(rec: AttendanceRecord) {
    const ok = window.confirm(`Hapus hanya catatan absensi ${rec.employeeName} tanggal ${rec.workDate}? Data karyawan dan catatan lain tidak akan dihapus.`);
    if (!ok) return;
    try {
      await deleteAttendanceRecord(rec.id);
      setAttRecords((prev) => prev.filter((item) => item.id !== rec.id));
      await loadDashboard();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Gagal menghapus data absensi.');
    }
  }

  async function handleDeleteLeave(lv: LeaveRequestRecord) {
    const ok = window.confirm(`Hapus hanya pengajuan ${lv.leaveType} milik ${lv.employeeName} tanggal ${lv.startDate} s.d. ${lv.endDate}? Catatan absensi yang sudah terbentuk tidak ikut dihapus.`);
    if (!ok) return;
    try {
      await deleteLeaveRequest(lv.id);
      setLeaves((prev) => prev.filter((item) => item.id !== lv.id));
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Gagal menghapus pengajuan cuti.');
    }
  }

  async function handleDeletePayslip(slip: PayslipRecord) {
    const warning = slip.status === 'Terbit'
      ? 'PERINGATAN: Slip ini sudah diterbitkan dan mungkin sudah dilihat/diunduh karyawan. Penghapusan akan menghilangkan akses slip tersebut. Lanjutkan?'
      : 'Hapus draft slip gaji ini?';
    if (!window.confirm(`${warning}\n\nKaryawan: ${slip.employeeName}\nPeriode: ${slip.period}\nNomor: ${slip.slipNumber}`)) return;
    const typed = window.prompt(`Ketik nomor slip persis untuk mengonfirmasi: ${slip.slipNumber}`);
    if (typed === null) return;
    try {
      await deletePayslipRecord(slip.id, typed);
      setPayslips((prev) => prev.filter((item) => item.id !== slip.id));
      setPayrollBanner(`Slip ${slip.slipNumber} dihapus. Salinan data tersimpan di audit penghapusan.`);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Gagal menghapus slip gaji.');
    }
  }

  async function handleVerifyAttendance(decision: 'Disetujui' | 'Ditolak') {
    if (!reviewingAtt) return;
    const res = await verifyAttendanceRecord(reviewingAtt.id, decision, reviewNote || undefined);
    setAttRecords((prev) => prev.map((r) => (r.id === res.record.id ? res.record : r)));
    setReviewingAtt(null);
    setReviewNote('');
    loadDashboard();
  }

  async function handleReviewLeave(id: number, status: 'Disetujui' | 'Ditolak') {
    const res = await reviewLeaveRequest(
      id,
      status,
      status === 'Disetujui' ? 'Disetujui oleh HRD' : 'Tidak disetujui oleh HRD',
    );
    setLeaves((prev) => prev.map((l) => (l.id === res.leave.id ? res.leave : l)));
    loadDashboard();
  }

  async function handleGeneratePayslips(recalculateDrafts = false) {
    setPayrollBanner(null);
    const days = Math.max(1, Math.min(31, Number(payrollWorkingDays) || 22));
    const res = await generateMonthlyPayslips(payrollPeriod, days, recalculateDrafts);
    if (recalculateDrafts) {
      setPayrollBanner(
        `Berhasil menghitung ${res.generatedCount} draft baru dan memperbarui ${res.updatedDraftCount} draft sesuai sistem penggajian terbaru (${res.period}).`,
      );
    } else {
      setPayrollBanner(
        res.generatedCount > 0
          ? `Berhasil menghitung ${res.generatedCount} draft slip gaji baru untuk periode ${res.period}.`
          : `Semua karyawan aktif sudah memiliki slip gaji pada periode ${res.period}. Gunakan "Hitung Ulang Draft" untuk memperbarui draft.`,
      );
    }
    await loadPayslips();
  }

  async function handleSavePayslipEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingSlip) return;
    const res = await updatePayslipComponents(editingSlip.id, {
      salaryType: editingSlip.salaryType,
      dailySalary: Number(editingSlip.dailySalary),
      pph21Applied: editingSlip.pph21Applied,
      presentDays: Number(editingSlip.presentDays),
      baseSalary: Number(editingSlip.baseSalary),
      allowanceTransport: Number(editingSlip.allowanceTransport),
      allowanceMeal: Number(editingSlip.allowanceMeal),
      allowancePosition: Number(editingSlip.allowancePosition),
      overtimePay: Number(editingSlip.overtimePay),
      bonus: Number(editingSlip.bonus),
      deductionLate: Number(editingSlip.deductionLate),
      deductionAlpha: Number(editingSlip.deductionAlpha),
      deductionBpjsKes: Number(editingSlip.deductionBpjsKes),
      deductionBpjsTk: Number(editingSlip.deductionBpjsTk),
      deductionPph21: editingSlip.pph21Applied ? Number(editingSlip.deductionPph21) : 0,
      deductionKasbon: Number(editingSlip.deductionKasbon),
      notes: editingSlip.notes,
    });
    setPayslips((prev) => prev.map((p) => (p.id === res.payslip.id ? res.payslip : p)));
    setEditingSlip(null);
  }

  async function handlePublishSlip(id: number) {
    const res = await publishPayslip(id);
    setPayslips((prev) => prev.map((p) => (p.id === res.payslip.id ? res.payslip : p)));
    setPayrollBanner(`Slip ${res.payslip.slipNumber} diterbitkan dan notifikasi dikirim ke karyawan.`);
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSettingsSavedMsg(null);
    const res = await updateCompanySettings(settingsForm);
    setSettingsForm(res.settings);
    onSettingsUpdated(res.settings);
    setSettingsSavedMsg('Pengaturan sistem berhasil disimpan.');
  }

  async function handleAddHoliday(e: FormEvent) {
    e.preventDefault();
    if (!newHolidayDate || !newHolidayDesc) return;
    const res = await addHoliday(newHolidayDate, newHolidayDesc);
    setHolidays((prev) => [...prev, res.holiday]);
    setNewHolidayDate('');
    setNewHolidayDesc('');
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'karyawan', label: 'Karyawan', icon: Users },
    { id: 'monitoring', label: 'Monitoring', icon: CalendarCheck },
    { id: 'izin', label: 'Izin & Cuti', icon: FileSpreadsheet },
    { id: 'penggajian', label: 'Penggajian', icon: Wallet },
    { id: 'jadwal', label: 'Jadwal Shift', icon: CalendarDays },
    { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
  ];

  const divisions = Array.from(new Set(employees.map((e) => e.division)));
  const filteredEmployees = employees.filter(
    (e) =>
      e.fullName.toLowerCase().includes(empSearch.toLowerCase()) ||
      e.nik.toLowerCase().includes(empSearch.toLowerCase()) ||
      e.division.toLowerCase().includes(empSearch.toLowerCase()),
  );

  return (
    <div className="min-h-screen bg-[#0D1219] text-[#F1F5F9] flex flex-col lg:flex-row">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#141B24] border-r border-slate-800 p-5 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-lg bg-[#14B8A6] text-[#042F2E] font-display font-bold text-base flex items-center justify-center shrink-0">
              {companyInitials}
            </div>
            <div className="min-w-0">
              <span className="block font-display font-bold text-lg text-slate-100 whitespace-nowrap truncate">
                {initialSettings.companyName} HR
              </span>
              <span className="block text-[10px] text-slate-500">Kode: {companySlug}</span>
            </div>
          </div>

          <nav className="space-y-1" aria-label="Navigasi Admin">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors ${
                    active
                      ? 'bg-[#14B8A6]/15 text-[#2DD4BF]'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div className="px-2">
            <p className="text-sm font-medium text-slate-100 truncate">{user.fullName}</p>
            <p className="text-xs text-slate-400 truncate">Admin / HRD</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-sm font-medium flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header + Scrollable Tabs */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#141B24]/95 backdrop-blur-md border-b border-slate-800">
        <div className="min-h-[58px] px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-md bg-[#14B8A6] text-[#042F2E] font-display font-bold text-xs flex items-center justify-center shrink-0">
              {companyInitials}
            </div>
            <div className="min-w-0">
              <span className="block font-display font-semibold text-sm text-slate-100 truncate">
                {initialSettings.companyName} HR
              </span>
              <span className="block text-[10px] text-slate-500">Kode: {companySlug}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[38px] px-2.5 text-xs text-slate-300 hover:text-white inline-flex items-center gap-1"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
        <nav className="flex overflow-x-auto px-3 pb-2 gap-1.5" aria-label="Navigasi Admin Mobile">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[36px] px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  active ? 'bg-[#14B8A6] text-[#042F2E]' : 'bg-[#0D1219] text-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 w-full lg:pl-64">
        <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {/* DASHBOARD */}
          {activeTab === 'dashboard' && (
            <section className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <h1 className="text-2xl font-bold text-slate-100">Ringkasan Kehadiran</h1>
                  <p className="text-sm text-slate-400 mt-0.5">
                    Tanggal {summary?.todayDate || '-'} · {summary?.totalEmployees ?? 0} Karyawan Aktif
                  </p>
                </div>
              </div>

              {dashLoading || !summary ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
                  Memuat ringkasan dashboard...
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-5">
                      <span className="text-xs text-slate-400">Hadir Hari Ini</span>
                      <div className="text-3xl font-bold font-mono tabular-nums text-emerald-400 mt-1.5">
                        {summary.presentCount}
                      </div>
                    </div>
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-5">
                      <span className="text-xs text-slate-400">Terlambat</span>
                      <div className="text-3xl font-bold font-mono tabular-nums text-amber-400 mt-1.5">
                        {summary.lateCount}
                      </div>
                    </div>
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-5">
                      <span className="text-xs text-slate-400">Izin / Sakit / Cuti</span>
                      <div className="text-3xl font-bold font-mono tabular-nums text-sky-400 mt-1.5">
                        {summary.leaveCount}
                      </div>
                    </div>
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-5">
                      <span className="text-xs text-slate-400">Belum Absen</span>
                      <div className="text-3xl font-bold font-mono tabular-nums text-slate-200 mt-1.5">
                        {summary.notCheckedInCount}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                    {/* Grafik Kehadiran 7 Hari */}
                    <div className="lg:col-span-8 bg-[#141B24] border border-slate-800 rounded-xl p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-base font-semibold text-slate-100">
                          Tren Kehadiran 7 Hari Terakhir
                        </h2>
                        <div className="flex items-center gap-4 text-xs text-slate-300">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Hadir
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Terlambat
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> Izin/Cuti
                          </span>
                        </div>
                      </div>

                      <div className="w-full overflow-x-auto">
                        <svg
                          viewBox="0 0 640 220"
                          className="w-full min-w-[460px] h-52"
                          role="img"
                          aria-label="Grafik kehadiran mingguan"
                        >
                          {[0, 1, 2, 3, 4].map((line) => (
                            <line
                              key={line}
                              x1="32"
                              x2="620"
                              y1={20 + line * 40}
                              y2={20 + line * 40}
                              stroke="rgba(148,163,184,0.12)"
                              strokeWidth="1"
                            />
                          ))}
                          {summary.weeklySeries.map((day, idx) => {
                            const maxScale = Math.max(4, summary.totalEmployees);
                            const barGroupX = 54 + idx * 82;
                            const hHadir = (day.hadir / maxScale) * 150;
                            const hLate = (day.terlambat / maxScale) * 150;
                            const hIzin = (day.izin / maxScale) * 150;
                            return (
                              <g key={day.date}>
                                <rect
                                  x={barGroupX}
                                  y={180 - hHadir}
                                  width="14"
                                  height={Math.max(2, hHadir)}
                                  rx="2"
                                  fill="#10B981"
                                >
                                  <title>{`${day.date}: Hadir ${day.hadir}`}</title>
                                </rect>
                                <rect
                                  x={barGroupX + 18}
                                  y={180 - hLate}
                                  width="14"
                                  height={Math.max(2, hLate)}
                                  rx="2"
                                  fill="#F59E0B"
                                >
                                  <title>{`${day.date}: Terlambat ${day.terlambat}`}</title>
                                </rect>
                                <rect
                                  x={barGroupX + 36}
                                  y={180 - hIzin}
                                  width="14"
                                  height={Math.max(2, hIzin)}
                                  rx="2"
                                  fill="#38BDF8"
                                >
                                  <title>{`${day.date}: Izin/Cuti ${day.izin}`}</title>
                                </rect>
                                <text
                                  x={barGroupX + 25}
                                  y="204"
                                  textAnchor="middle"
                                  fill="#94A3B8"
                                  fontSize="11"
                                  fontFamily="JetBrains Mono, monospace"
                                >
                                  {day.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    </div>

                    {/* Antrean Tindak Lanjut */}
                    <div className="lg:col-span-4 bg-[#141B24] border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
                      <div className="space-y-4">
                        <h2 className="text-base font-semibold text-slate-100">
                          Perlu Tindakan Admin
                        </h2>
                        <div className="space-y-3">
                          <div className="bg-[#0D1219] border border-slate-800 rounded-lg p-3.5 flex items-center justify-between">
                            <div>
                              <p className="text-sm font-medium text-slate-100">
                                Verifikasi Foto / Radius
                              </p>
                              <p className="text-xs text-slate-400">
                                {summary.pendingVerifications} absensi menunggu tinjauan
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('monitoring')}
                              className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#14B8A6]/15 text-[#2DD4BF] text-xs font-medium hover:bg-[#14B8A6]/25"
                            >
                              Tinjau
                            </button>
                          </div>

                          <div className="bg-[#0D1219] border border-slate-800 rounded-lg p-3.5 flex items-center justify-between">
                            <div>
                              <p className="text-sm font-medium text-slate-100">
                                Persetujuan Izin &amp; Cuti
                              </p>
                              <p className="text-xs text-slate-400">
                                {summary.pendingLeaves} pengajuan menunggu
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('izin')}
                              className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#14B8A6]/15 text-[#2DD4BF] text-xs font-medium hover:bg-[#14B8A6]/25"
                            >
                              Proses
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* MANAJEMEN KARYAWAN */}
          {activeTab === 'karyawan' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-100">Manajemen Karyawan</h1>
                  <p className="text-sm text-slate-400">
                    Kelola data karyawan, divisi, jadwal shift, mode foto, dan gaji pokok
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewEmployeeModal}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] inline-flex items-center gap-2 self-start"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Tambah Karyawan</span>
                </button>
              </div>

              {empBanner && (
                <div
                  role="status"
                  className="flex items-start justify-between gap-3 text-sm text-emerald-200 bg-emerald-950/40 border border-emerald-900 rounded-lg p-3"
                >
                  <span>{empBanner}</span>
                  <button
                    type="button"
                    onClick={() => setEmpBanner(null)}
                    aria-label="Tutup pemberitahuan"
                    className="text-emerald-300 hover:text-white"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Cari nama, NIK, atau divisi..."
                  aria-label="Cari karyawan"
                  className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-lg bg-[#141B24] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="bg-[#141B24] border border-slate-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#0D1219] border-b border-slate-800 text-xs text-slate-400">
                      <tr>
                        <th className="py-3 px-4 font-medium">NIK</th>
                        <th className="py-3 px-4 font-medium">Nama</th>
                        <th className="py-3 px-4 font-medium">Divisi &amp; Jabatan</th>
                        <th className="py-3 px-4 font-medium">Shift</th>
                        <th className="py-3 px-4 font-medium">Mode Foto</th>
                        <th className="py-3 px-4 font-medium text-right">Gaji Pokok &amp; Harian</th>
                        <th className="py-3 px-4 font-medium text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredEmployees.map((emp) => (
                        <tr key={emp.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-4 font-mono text-xs text-slate-300">{emp.nik}</td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-100">{emp.fullName}</div>
                            <div className="text-xs text-slate-400">{emp.email}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-200">{emp.division}</div>
                            <div className="text-xs text-slate-400">{emp.position}</div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">
                            {emp.shiftStart}–{emp.shiftEnd}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-300">
                            {emp.requiredPhotoMode === 'selfie'
                              ? 'Selfie'
                              : emp.requiredPhotoMode === 'location'
                                ? 'Lokasi'
                                : 'Bebas'}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-200 whitespace-nowrap">
                            <div>{formatRupiah(emp.baseSalary)}</div>
                            <div className="text-xs text-slate-400">
                              {emp.salaryType === 'daily' ? 'Harian' : 'Bulanan'} · {formatRupiah(emp.dailySalary)}/hr
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                aria-label={`Edit ${emp.fullName}`}
                                onClick={() => openEditEmployeeModal(emp)}
                                className="min-h-[36px] min-w-[36px] rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 flex items-center justify-center"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              {emp.id !== user.id && (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Nonaktifkan ${emp.fullName}`}
                                    title="Nonaktifkan (data tetap tersimpan)"
                                    onClick={async () => {
                                      await deactivateEmployee(emp.id);
                                      loadEmployees();
                                    }}
                                    className="min-h-[36px] min-w-[36px] rounded-md border border-slate-700 text-amber-400 hover:bg-amber-950/40 flex items-center justify-center"
                                  >
                                    <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Hapus Karyawan ${emp.fullName}`}
                                    onClick={() => {
                                      setEmpBanner(null);
                                      setDeletingEmp(emp);
                                    }}
                                    className="min-h-[36px] px-3 rounded-md border border-rose-900 text-rose-300 text-xs font-semibold hover:bg-rose-950/50 inline-flex items-center gap-1.5"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Hapus Karyawan</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* MONITORING ABSENSI */}
          {activeTab === 'monitoring' && (
            <section className="space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-100">Monitoring Absensi</h1>
                  <p className="text-sm text-slate-400">
                    Periksa foto kamera, koordinat GPS, verifikasi absensi, dan ekspor laporan
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthenticatedBlob(
                        `/api/reports/export?format=csv&date=${attFilterDate}&division=${encodeURIComponent(attFilterDivision)}&search=${encodeURIComponent(attSearch)}`,
                        `laporan-absensi.csv`,
                      )
                    }
                    className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-700 bg-[#141B24] text-xs font-medium text-slate-200 hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ekspor CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthenticatedBlob(
                        `/api/reports/export?format=xls&date=${attFilterDate}&division=${encodeURIComponent(attFilterDivision)}&search=${encodeURIComponent(attSearch)}`,
                        `laporan-absensi.xls`,
                      )
                    }
                    className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-700 bg-[#141B24] text-xs font-medium text-slate-200 hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ekspor Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthenticatedBlob(
                        `/api/reports/export?format=pdf&date=${attFilterDate}&division=${encodeURIComponent(attFilterDivision)}&search=${encodeURIComponent(attSearch)}`,
                        `laporan-absensi.pdf`,
                      )
                    }
                    className="min-h-[40px] px-3 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-xs font-semibold hover:bg-[#2DD4BF] inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ekspor PDF</span>
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#141B24] border border-slate-800 rounded-xl p-4">
                <input
                  type="text"
                  value={attSearch}
                  onChange={(e) => setAttSearch(e.target.value)}
                  placeholder="Cari nama / NIK..."
                  aria-label="Cari absensi"
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
                />
                <input
                  type="date"
                  value={attFilterDate}
                  onChange={(e) => setAttFilterDate(e.target.value)}
                  aria-label="Filter tanggal"
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                />
                <select
                  value={attFilterDivision}
                  onChange={(e) => setAttFilterDivision(e.target.value)}
                  aria-label="Filter divisi"
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
                >
                  <option value="">Semua Divisi</option>
                  {divisions.map((div) => (
                    <option key={div} value={div}>
                      {div}
                    </option>
                  ))}
                </select>
                <select
                  value={attFilterVerif}
                  onChange={(e) => setAttFilterVerif(e.target.value)}
                  aria-label="Filter verifikasi"
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
                >
                  <option value="">Semua Status Verifikasi</option>
                  <option value="Menunggu">Menunggu</option>
                  <option value="Disetujui">Disetujui</option>
                  <option value="Ditolak">Ditolak</option>
                </select>
              </div>

              {attLoading ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
                  Memuat data absensi...
                </div>
              ) : attRecords.length === 0 ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
                  Tidak ada data absensi sesuai filter yang dipilih.
                </div>
              ) : (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-[#0D1219] border-b border-slate-800 text-xs text-slate-400">
                        <tr>
                          <th className="py-3 px-4 font-medium">Foto</th>
                          <th className="py-3 px-4 font-medium">Karyawan</th>
                          <th className="py-3 px-4 font-medium">Tanggal</th>
                          <th className="py-3 px-4 font-medium">Jam Masuk / Pulang</th>
                          <th className="py-3 px-4 font-medium">Lokasi GPS</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium">Verifikasi</th>
                          <th className="py-3 px-4 font-medium text-right">Tindakan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {attRecords.map((rec) => (
                          <tr key={rec.id} className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-4">
                              {rec.checkInPhotoUrl ? (
                                <button
                                  type="button"
                                  aria-label={`Lihat foto ${rec.employeeName}`}
                                  onClick={() => {
                                    setReviewingAtt(rec);
                                    setReviewNote(rec.verificationNote || '');
                                  }}
                                  className="w-12 h-9 rounded-md overflow-hidden border border-slate-700 hover:border-[#14B8A6] block"
                                >
                                  <img
                                    src={rec.checkInPhotoUrl}
                                    alt={`Thumbnail absensi ${rec.employeeName}`}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ) : (
                                <span className="text-xs text-slate-500">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="font-medium text-slate-100">{rec.employeeName}</div>
                              <div className="text-xs text-slate-400 font-mono">
                                {rec.employeeNik} · {rec.division}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">
                              {rec.workDate}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">
                              {rec.checkInAt ? rec.checkInAt.slice(11, 16) : '--:--'} /{' '}
                              {rec.checkOutAt ? rec.checkOutAt.slice(11, 16) : '--:--'}
                            </td>
                            <td className="py-2.5 px-4 text-xs">
                              {rec.checkInLat !== null && rec.checkInLng !== null ? (
                                <a
                                  href={`https://maps.google.com/?q=${rec.checkInLat},${rec.checkInLng}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#2DD4BF] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{rec.checkInDistanceM ?? 0} m</span>
                                </a>
                              ) : (
                                <span className="text-slate-500">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4">
                              <StatusLabel value={rec.status} />
                            </td>
                            <td className="py-2.5 px-4">
                              <StatusLabel value={rec.verificationStatus} />
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewingAtt(rec);
                                    setReviewNote(rec.verificationNote || '');
                                  }}
                                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-800"
                                >
                                  Tinjau
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAttendance(rec)}
                                  aria-label={`Hapus absensi ${rec.employeeName} ${rec.workDate}`}
                                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-rose-700/70 text-xs font-medium text-rose-300 hover:bg-rose-950/50"
                                >
                                  <Trash2 className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* PERSETUJUAN IZIN & CUTI */}
          {activeTab === 'izin' && (
            <section className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-slate-100">Persetujuan Izin, Sakit &amp; Cuti</h1>
                <p className="text-sm text-slate-400">
                  Pengajuan yang disetujui otomatis memperbarui catatan absensi karyawan
                </p>
              </div>

              {leavesLoading ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
                  Memuat daftar pengajuan...
                </div>
              ) : leaves.length === 0 ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
                  Belum ada pengajuan izin atau cuti.
                </div>
              ) : (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl divide-y divide-slate-800">
                  {leaves.map((lv) => (
                    <div
                      key={lv.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-100">{lv.employeeName}</span>
                          <span className="text-xs font-mono text-slate-400">{lv.employeeNik}</span>
                          <span className="text-slate-500">·</span>
                          <span className="text-xs font-medium text-sky-400">{lv.leaveType}</span>
                          <span className="text-slate-500">·</span>
                          <span className="text-xs font-mono text-slate-300">
                            {lv.startDate} s.d. {lv.endDate}
                          </span>
                        </div>
                        <p className="text-sm text-slate-300">{lv.reason}</p>
                        {lv.attachmentUrl && (
                          <a
                            href={lv.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#2DD4BF] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Lampiran: {lv.attachmentName || 'Berkas'}</span>
                          </a>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <StatusLabel value={lv.status} />
                        {lv.status === 'Menunggu' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleReviewLeave(lv.id, 'Disetujui')}
                              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-xs font-semibold hover:bg-[#2DD4BF]"
                            >
                              Setujui
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReviewLeave(lv.id, 'Ditolak')}
                              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-rose-700/70 text-rose-300 text-xs font-medium hover:bg-rose-950/50"
                            >
                              Tolak
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteLeave(lv)}
                          className="min-h-[40px] px-3 py-2 rounded-lg border border-rose-700/70 text-rose-300 text-xs font-medium hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* PENGGAJIAN & SLIP GAJI */}
          {activeTab === 'penggajian' && (
            <section className="space-y-5">
              <div className="flex flex-col gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-100">Penggajian &amp; Slip Gaji</h1>
                  <p className="text-sm text-slate-400">
                    Hitung otomatis komponen gaji dari data absensi, tinjau, lalu terbitkan ke karyawan
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="month"
                    value={payrollPeriod}
                    onChange={(e) => setPayrollPeriod(e.target.value)}
                    aria-label="Periode penggajian"
                    className="min-h-[42px] px-3 py-1.5 rounded-lg bg-[#141B24] border border-slate-700 text-sm text-slate-100 font-mono"
                  />
                  <div className="flex items-center gap-1.5 bg-[#141B24] border border-slate-700 rounded-lg px-2.5 min-h-[42px]">
                    <label htmlFor="payroll-workdays" className="text-xs text-slate-400 whitespace-nowrap">
                      Hari Kerja:
                    </label>
                    <input
                      id="payroll-workdays"
                      type="number"
                      min={1}
                      max={31}
                      value={payrollWorkingDays}
                      onChange={(e) => setPayrollWorkingDays(Number(e.target.value))}
                      className="w-12 bg-transparent text-sm text-slate-100 font-mono text-center focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPayrollConfigModalOpen(true)}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-700 bg-[#141B24] text-sm font-medium text-slate-200 hover:bg-slate-800 inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
                    <span>Atur Sistem Penggajian</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGeneratePayslips(false)}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-sm font-semibold hover:bg-[#2DD4BF] whitespace-nowrap"
                  >
                    Hitung &amp; Buat Draft Gaji
                  </button>
                  {payslips.some((p) => p.status === 'Draft') && (
                    <button
                      type="button"
                      onClick={() => handleGeneratePayslips(true)}
                      className="min-h-[42px] px-3.5 py-2 rounded-lg border border-teal-700/70 bg-teal-950/30 text-xs font-semibold text-[#2DD4BF] hover:bg-teal-950/60 whitespace-nowrap"
                    >
                      Hitung Ulang Draft
                    </button>
                  )}
                </div>
              </div>

              {/* Active Payroll Rules Summary Strip */}
              <div className="bg-[#141B24] border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-300">
                  <span>
                    Skema Default:{' '}
                    <strong className="text-slate-100">
                      {settingsForm.payrollMode === 'daily' ? 'Harian' : 'Bulanan'}
                    </strong>
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span>
                    Pajak PPh 21:{' '}
                    <strong className={settingsForm.pph21Enabled ? 'text-emerald-400' : 'text-amber-300'}>
                      {settingsForm.pph21Enabled ? 'Aktif' : 'Nonaktif (Rp 0)'}
                    </strong>
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span>
                    BPJS:{' '}
                    <strong className={settingsForm.bpjsEnabled ? 'text-emerald-400' : 'text-amber-300'}>
                      {settingsForm.bpjsEnabled
                        ? `Aktif (${(settingsForm.bpjsKesRate * 100).toFixed(1)}% + ${(settingsForm.bpjsTkRate * 100).toFixed(1)}%)`
                        : 'Nonaktif'}
                    </strong>
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Terlambat: {formatRupiah(settingsForm.lateDeductionPerMinute)}/mnt
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Lembur: {settingsForm.overtimeMultiplier}×
                  </span>
                </div>
              </div>

              {payrollBanner && (
                <div
                  role="status"
                  className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-700/60 text-sm text-emerald-300"
                >
                  {payrollBanner}
                </div>
              )}

              {payrollLoading ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
                  Memuat daftar slip gaji periode {payrollPeriod}...
                </div>
              ) : payslips.length === 0 ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-8 text-center space-y-3">
                  <p className="text-sm text-slate-400">
                    Belum ada slip gaji untuk periode {payrollPeriod}.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleGeneratePayslips(false)}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-sm font-semibold hover:bg-[#2DD4BF]"
                  >
                    Hitung Draft Periode {payrollPeriod}
                  </button>
                </div>
              ) : (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-[#0D1219] border-b border-slate-800 text-xs text-slate-400">
                        <tr>
                          <th className="py-3 px-2.5 font-medium">Karyawan &amp; Slip</th>
                          <th className="py-3 px-2.5 font-medium">Skema / Harian</th>
                          <th className="py-3 px-2.5 font-medium">Hadir</th>
                          <th className="py-3 px-2.5 font-medium text-right">Pendapatan</th>
                          <th className="py-3 px-2.5 font-medium text-right">Potongan</th>
                          <th className="py-3 px-2.5 font-medium text-right">Gaji Bersih</th>
                          <th className="py-3 px-2.5 font-medium">Status</th>
                          <th className="py-3 px-2.5 font-medium text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {payslips.map((slip) => (
                          <tr key={slip.id} className="hover:bg-slate-800/30">
                            <td className="py-3 px-2.5 whitespace-nowrap">
                              <div className="font-medium text-slate-100">{slip.employeeName}</div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {slip.slipNumber}
                              </div>
                            </td>
                            <td className="py-3 px-2.5 font-mono text-xs text-slate-300 whitespace-nowrap tabular-nums">
                              <div>{slip.salaryType === 'daily' ? 'Harian' : 'Bulanan'}</div>
                              <div className="text-slate-400">{formatRupiah(slip.dailySalary)}/hr</div>
                            </td>
                            <td className="py-3 px-2.5 font-mono text-xs text-slate-300 whitespace-nowrap">
                              <div>{slip.presentDays} hr</div>
                              <div className="text-[11px] text-slate-400">{slip.lateMinutes} mnt telat</div>
                            </td>
                            <td className="py-3 px-2.5 font-mono tabular-nums text-right text-emerald-400 whitespace-nowrap">
                              {formatRupiah(slip.totalEarnings)}
                            </td>
                            <td className="py-3 px-2.5 font-mono tabular-nums text-right text-rose-400 whitespace-nowrap">
                              <div>{formatRupiah(slip.totalDeductions)}</div>
                              <div className="text-[11px] text-slate-400">
                                {slip.pph21Applied
                                  ? `PPh ${formatRupiah(slip.deductionPph21)}`
                                  : 'PPh Nonaktif'}
                              </div>
                            </td>
                            <td className="py-3 px-2.5 font-mono tabular-nums text-right font-semibold text-slate-100 whitespace-nowrap">
                              {formatRupiah(slip.netSalary)}
                            </td>
                            <td className="py-3 px-2.5 whitespace-nowrap">
                              <StatusLabel value={slip.status} />
                            </td>
                            <td className="py-3 px-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingSlip({ ...slip })}
                                  className="min-h-[34px] px-2.5 py-1 rounded-md border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPreviewSlip(slip)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-md border border-slate-700 text-xs text-slate-200 hover:bg-slate-800"
                                >
                                  PDF
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePayslip(slip)}
                                  aria-label={`Hapus slip ${slip.slipNumber}`}
                                  className="min-h-[34px] px-2.5 py-1 rounded-md border border-rose-700/70 text-xs text-rose-300 hover:bg-rose-950/50"
                                >
                                  <Trash2 className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />Hapus
                                </button>
                                {slip.status === 'Draft' && (
                                  <button
                                    type="button"
                                    onClick={() => handlePublishSlip(slip.id)}
                                    className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#14B8A6] text-[#042F2E] text-xs font-semibold hover:bg-[#2DD4BF]"
                                  >
                                    Terbitkan
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* JADWAL SHIFT */}
          {activeTab === 'jadwal' && <ShiftSchedulePanel />}

          {/* PENGATURAN SISTEM */}
          {activeTab === 'pengaturan' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 space-y-6">
                <form
                  onSubmit={handleSaveSettings}
                  className="bg-[#141B24] border border-slate-800 rounded-xl p-6 space-y-5"
                >
                  <div>
                    <h1 className="text-xl font-bold text-slate-100">Pengaturan Absensi &amp; Geofencing</h1>
                    <p className="text-sm text-slate-400">
                      Konfigurasi titik kantor, radius absen, toleransi keterlambatan, dan kebijakan mode foto
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 sm:col-span-2">
                      <label htmlFor="set-company" className="block text-sm text-slate-200">
                        Nama Perusahaan
                      </label>
                      <input
                        id="set-company"
                        type="text"
                        required
                        value={settingsForm.companyName}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, companyName: e.target.value })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <label htmlFor="set-address" className="block text-sm text-slate-200">
                        Alamat Kantor
                      </label>
                      <input
                        id="set-address"
                        type="text"
                        required
                        value={settingsForm.companyAddress}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, companyAddress: e.target.value })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="set-start" className="block text-sm text-slate-200">
                        Jam Masuk Default
                      </label>
                      <input
                        id="set-start"
                        type="time"
                        required
                        value={settingsForm.workStart}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, workStart: e.target.value })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="set-end" className="block text-sm text-slate-200">
                        Jam Pulang Default
                      </label>
                      <input
                        id="set-end"
                        type="time"
                        required
                        value={settingsForm.workEnd}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, workEnd: e.target.value })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="set-tol" className="block text-sm text-slate-200">
                        Toleransi Terlambat (Menit)
                      </label>
                      <input
                        id="set-tol"
                        type="number"
                        min={0}
                        max={180}
                        required
                        value={settingsForm.lateToleranceMinutes}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            lateToleranceMinutes: Number(e.target.value),
                          })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="set-radius" className="block text-sm text-slate-200">
                        Radius Geofence Kantor (Meter)
                      </label>
                      <input
                        id="set-radius"
                        type="number"
                        min={10}
                        max={50000}
                        required
                        value={settingsForm.geofenceRadiusMeters}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            geofenceRadiusMeters: Number(e.target.value),
                          })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="set-lat" className="block text-sm text-slate-200">
                        Latitude Kantor
                      </label>
                      <input
                        id="set-lat"
                        type="number"
                        step="0.000001"
                        required
                        value={settingsForm.officeLat}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, officeLat: Number(e.target.value) })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="set-lng" className="block text-sm text-slate-200">
                        Longitude Kantor
                      </label>
                      <input
                        id="set-lng"
                        type="number"
                        step="0.000001"
                        required
                        value={settingsForm.officeLng}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, officeLng: Number(e.target.value) })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!navigator.geolocation) return;
                          navigator.geolocation.getCurrentPosition((pos) => {
                            setSettingsForm((prev) => ({
                              ...prev,
                              officeLat: Number(pos.coords.latitude.toFixed(6)),
                              officeLng: Number(pos.coords.longitude.toFixed(6)),
                            }));
                          });
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-700 bg-[#0D1219] text-xs font-medium text-[#2DD4BF] hover:bg-slate-800 inline-flex items-center gap-1.5"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Gunakan Koordinat GPS Perangkat Saat Ini</span>
                      </button>
                    </div>
                  </div>

                  {/* Mode Foto Wajib per Divisi */}
                  <div className="space-y-2.5 border-t border-slate-800 pt-4">
                    <h2 className="text-sm font-semibold text-slate-200">
                      Mode Foto Wajib per Divisi
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {Object.entries(settingsForm.divisionPhotoModes).map(([divName, mode]) => (
                        <div
                          key={divName}
                          className="flex items-center justify-between gap-2 bg-[#0D1219] border border-slate-800 rounded-lg px-3 py-2"
                        >
                          <span className="text-xs text-slate-200 truncate">{divName}</span>
                          <select
                            aria-label={`Mode foto divisi ${divName}`}
                            value={mode}
                            onChange={(e) =>
                              setSettingsForm({
                                ...settingsForm,
                                divisionPhotoModes: {
                                  ...settingsForm.divisionPhotoModes,
                                  [divName]: e.target.value as RequiredPhotoMode,
                                },
                              })
                            }
                            className="min-h-[34px] px-2 py-1 rounded bg-[#141B24] border border-slate-700 text-xs text-slate-100"
                          >
                            <option value="selfie">Mode A: Selfie</option>
                            <option value="location">Mode B: Lokasi</option>
                            <option value="any">Bebas</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>

                  {settingsSavedMsg && (
                    <p className="text-sm text-emerald-400" role="status">
                      {settingsSavedMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] text-sm font-semibold hover:bg-[#2DD4BF]"
                  >
                    Simpan Pengaturan
                  </button>
                </form>

                {/* Konfigurasi Sistem Penggajian */}
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6">
                  <PayrollSettingsPanel
                    settings={settingsForm}
                    onSaved={(updated, appliedToAll) => {
                      setSettingsForm(updated);
                      setPayrollWorkingDays(updated.defaultWorkingDays);
                      onSettingsUpdated(updated);
                      if (appliedToAll) loadEmployees();
                    }}
                  />
                </div>
              </div>

              {/* Hari Libur */}
              <div className="lg:col-span-5 bg-[#141B24] border border-slate-800 rounded-xl p-6 space-y-4">
                <h2 className="text-lg font-semibold text-slate-100">Daftar Hari Libur</h2>
                <form onSubmit={handleAddHoliday} className="space-y-3">
                  <input
                    type="date"
                    required
                    value={newHolidayDate}
                    onChange={(e) => setNewHolidayDate(e.target.value)}
                    aria-label="Tanggal libur"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={newHolidayDesc}
                    onChange={(e) => setNewHolidayDesc(e.target.value)}
                    placeholder="Keterangan hari libur..."
                    aria-label="Keterangan hari libur"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
                  />
                  <button
                    type="submit"
                    className="w-full min-h-[42px] px-4 py-2 rounded-lg border border-slate-700 bg-[#1A2330] text-sm font-medium text-slate-100 hover:bg-slate-800"
                  >
                    Tambah Hari Libur
                  </button>
                </form>

                <ul className="divide-y divide-slate-800 pt-2">
                  {holidays.map((h) => (
                    <li key={h.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-[#2DD4BF]">{h.holidayDate}</p>
                        <p className="text-sm text-slate-200">{h.description}</p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Hapus hari libur ${h.description}`}
                        onClick={async () => {
                          await deleteHoliday(h.id);
                          setHolidays((prev) => prev.filter((item) => item.id !== h.id));
                        }}
                        className="min-h-[36px] min-w-[36px] rounded-md border border-slate-700 text-rose-400 hover:bg-rose-950/40 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </div>
      </main>

      {deletingEmp && (
        <DeleteEmployeeDialog
          employee={deletingEmp}
          onClose={() => setDeletingEmp(null)}
          onDeleted={(message) => {
            setDeletingEmp(null);
            setEmpBanner(message);
            loadEmployees();
            loadDashboard();
          }}
        />
      )}

      {/* MODAL: Tambah / Edit Karyawan */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="emp-modal-title"
        >
          <form
            onSubmit={handleSaveEmployee}
            className="max-w-2xl w-full bg-[#141B24] border border-slate-700 rounded-xl p-6 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 id="emp-modal-title" className="text-lg font-semibold text-slate-100">
                {editingEmp ? `Edit Karyawan — ${editingEmp.fullName}` : 'Tambah Karyawan Baru'}
              </h2>
              <button
                type="button"
                aria-label="Tutup form karyawan"
                onClick={() => setEmpModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <div>
                <label htmlFor="emp-nik" className="block text-xs text-slate-300 mb-1">NIK</label>
                <input
                  id="emp-nik"
                  required
                  value={empForm.nik}
                  onChange={(e) => setEmpForm({ ...empForm, nik: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                />
              </div>
              <div>
                <label htmlFor="emp-name" className="block text-xs text-slate-300 mb-1">Nama Lengkap</label>
                <input
                  id="emp-name"
                  required
                  value={empForm.fullName}
                  onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                />
              </div>
              <div>
                <label htmlFor="emp-email" className="block text-xs text-slate-300 mb-1">Email</label>
                <input
                  id="emp-email"
                  type="email"
                  required
                  value={empForm.email}
                  onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                />
              </div>
              <div>
                <label htmlFor="emp-pass" className="block text-xs text-slate-300 mb-1">
                  {editingEmp ? 'Kata Sandi Baru (Opsional)' : 'Kata Sandi Awal'}
                </label>
                <input
                  id="emp-pass"
                  type="password"
                  required={!editingEmp}
                  value={empForm.password}
                  onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                />
              </div>
              <div>
                <label htmlFor="emp-div" className="block text-xs text-slate-300 mb-1">Divisi</label>
                <input
                  id="emp-div"
                  required
                  value={empForm.division}
                  onChange={(e) => setEmpForm({ ...empForm, division: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                />
              </div>
              <div>
                <label htmlFor="emp-pos" className="block text-xs text-slate-300 mb-1">Jabatan</label>
                <input
                  id="emp-pos"
                  required
                  value={empForm.position}
                  onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                />
              </div>
              <div>
                <label htmlFor="emp-role" className="block text-xs text-slate-300 mb-1">Peran</label>
                <select
                  id="emp-role"
                  value={empForm.role}
                  onChange={(e) => setEmpForm({ ...empForm, role: e.target.value as UserRole })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                >
                  <option value="employee">Karyawan</option>
                  <option value="admin">Admin / HRD</option>
                </select>
              </div>
              <div>
                <label htmlFor="emp-photo-mode" className="block text-xs text-slate-300 mb-1">Mode Foto Wajib</label>
                <select
                  id="emp-photo-mode"
                  value={empForm.requiredPhotoMode}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, requiredPhotoMode: e.target.value as RequiredPhotoMode })
                  }
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                >
                  <option value="any">Ikuti Divisi / Bebas</option>
                  <option value="selfie">Mode A: Selfie (Kamera Depan)</option>
                  <option value="location">Mode B: Lokasi (Kamera Belakang)</option>
                </select>
              </div>
              <div>
                <label htmlFor="emp-in" className="block text-xs text-slate-300 mb-1">Jam Masuk Shift</label>
                <input
                  id="emp-in"
                  type="time"
                  required
                  value={empForm.shiftStart}
                  onChange={(e) => setEmpForm({ ...empForm, shiftStart: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                />
              </div>
              <div>
                <label htmlFor="emp-out" className="block text-xs text-slate-300 mb-1">Jam Pulang Shift</label>
                <input
                  id="emp-out"
                  type="time"
                  required
                  value={empForm.shiftEnd}
                  onChange={(e) => setEmpForm({ ...empForm, shiftEnd: e.target.value })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                />
              </div>
              <div>
                <label htmlFor="emp-salary-type" className="block text-xs text-slate-300 mb-1">
                  Skema Gaji
                </label>
                <select
                  id="emp-salary-type"
                  value={empForm.salaryType}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, salaryType: e.target.value as SalaryType })
                  }
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                >
                  <option value="monthly">Bulanan (Gaji Pokok Tetap)</option>
                  <option value="daily">Harian (Gaji/Hari × Hari Hadir)</option>
                </select>
              </div>
              <div>
                <label htmlFor="emp-daily-salary" className="block text-xs text-slate-300 mb-1">
                  Gaji Per Hari (Rp)
                </label>
                <div className="flex gap-2">
                  <input
                    id="emp-daily-salary"
                    type="number"
                    min={0}
                    required
                    value={empForm.dailySalary}
                    onChange={(e) => {
                      const nextDaily = Number(e.target.value);
                      setEmpForm((prev) => ({
                        ...prev,
                        dailySalary: nextDaily,
                        baseSalary:
                          prev.salaryType === 'daily'
                            ? deriveMonthlySalary(nextDaily, settingsForm.defaultWorkingDays)
                            : prev.baseSalary,
                      }));
                    }}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                  <button
                    type="button"
                    title={`Hitung dari Gaji Pokok ÷ ${settingsForm.defaultWorkingDays} hari`}
                    onClick={() =>
                      setEmpForm((prev) => ({
                        ...prev,
                        dailySalary: deriveDailySalary(
                          prev.baseSalary,
                          settingsForm.defaultWorkingDays,
                        ),
                      }))
                    }
                    className="min-h-[40px] px-2.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
                  >
                    ÷{settingsForm.defaultWorkingDays} hr
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="emp-salary" className="block text-xs text-slate-300 mb-1">
                  Gaji Pokok Bulanan (Rp)
                </label>
                <input
                  id="emp-salary"
                  type="number"
                  min={0}
                  required
                  value={empForm.baseSalary}
                  onChange={(e) => setEmpForm({ ...empForm, baseSalary: Number(e.target.value) })}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                />
              </div>
              <div>
                <label htmlFor="emp-trans" className="block text-xs text-slate-300 mb-1">Tunjangan Transport (Rp)</label>
                <input
                  id="emp-trans"
                  type="number"
                  min={0}
                  required
                  value={empForm.allowanceTransport}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, allowanceTransport: Number(e.target.value) })
                  }
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                />
              </div>
              <div>
                <label htmlFor="emp-meal" className="block text-xs text-slate-300 mb-1">Tunjangan Makan (Rp)</label>
                <input
                  id="emp-meal"
                  type="number"
                  min={0}
                  required
                  value={empForm.allowanceMeal}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, allowanceMeal: Number(e.target.value) })
                  }
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                />
              </div>
              <div>
                <label htmlFor="emp-pos-allow" className="block text-xs text-slate-300 mb-1">Tunjangan Jabatan (Rp)</label>
                <input
                  id="emp-pos-allow"
                  type="number"
                  min={0}
                  required
                  value={empForm.allowancePosition}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, allowancePosition: Number(e.target.value) })
                  }
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                />
              </div>
            </div>

            {empError && (
              <p className="text-sm text-rose-400" role="alert">
                {empError}
              </p>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-sm font-semibold hover:bg-[#2DD4BF]"
              >
                Simpan Data
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Verifikasi Foto Absensi Ukuran Penuh */}
      {reviewingAtt && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-att-title"
        >
          <div className="max-w-2xl w-full bg-[#141B24] border border-slate-700 rounded-xl p-6 space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="review-att-title" className="text-lg font-semibold text-slate-100">
                  Verifikasi Absensi — {reviewingAtt.employeeName}
                </h2>
                <p className="text-xs font-mono text-slate-400 mt-0.5">
                  {reviewingAtt.workDate} · Mode {reviewingAtt.photoMode || '-'} · Jarak{' '}
                  {reviewingAtt.checkInDistanceM ?? '-'} m
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup jendela verifikasi"
                onClick={() => setReviewingAtt(null)}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {reviewingAtt.checkInPhotoUrl && (
                <div className="space-y-1.5">
                  <span className="text-xs text-slate-400">
                    Foto Masuk ({reviewingAtt.checkInAt?.slice(11, 16) || '-'})
                  </span>
                  <img
                    src={reviewingAtt.checkInPhotoUrl}
                    alt="Foto absen masuk ukuran penuh"
                    className="w-full rounded-lg border border-slate-800 object-cover max-h-64"
                  />
                </div>
              )}
              {reviewingAtt.checkOutPhotoUrl && (
                <div className="space-y-1.5">
                  <span className="text-xs text-slate-400">
                    Foto Pulang ({reviewingAtt.checkOutAt?.slice(11, 16) || '-'})
                  </span>
                  <img
                    src={reviewingAtt.checkOutPhotoUrl}
                    alt="Foto absen pulang ukuran penuh"
                    className="w-full rounded-lg border border-slate-800 object-cover max-h-64"
                  />
                </div>
              )}
            </div>

            <div className="text-xs text-slate-400">
              Perangkat: <span className="text-slate-300">{reviewingAtt.deviceInfo || '-'}</span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="verif-note" className="block text-xs text-slate-300">
                Catatan Verifikasi Admin/HRD
              </label>
              <input
                id="verif-note"
                type="text"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Tambahkan catatan (mis. dinas luar disetujui)..."
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => handleVerifyAttendance('Ditolak')}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-rose-700 text-rose-300 text-sm font-medium hover:bg-rose-950/50"
              >
                Tolak (Tandai Alpha)
              </button>
              <button
                type="button"
                onClick={() => handleVerifyAttendance('Disetujui')}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-sm font-semibold hover:bg-[#2DD4BF] inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Setujui Absensi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Edit Komponen Slip Gaji */}
      {editingSlip && (() => {
        const previewEarnings =
          Math.round(editingSlip.baseSalary) +
          Math.round(editingSlip.allowanceTransport) +
          Math.round(editingSlip.allowanceMeal) +
          Math.round(editingSlip.allowancePosition) +
          Math.round(editingSlip.overtimePay) +
          Math.round(editingSlip.bonus);
        const previewPph = editingSlip.pph21Applied
          ? Math.round(editingSlip.deductionPph21)
          : 0;
        const previewDeductions =
          Math.round(editingSlip.deductionLate) +
          Math.round(editingSlip.deductionAlpha) +
          Math.round(editingSlip.deductionBpjsKes) +
          Math.round(editingSlip.deductionBpjsTk) +
          previewPph +
          Math.round(editingSlip.deductionKasbon);
        const previewNet = Math.max(0, previewEarnings - previewDeductions);

        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-slip-title"
          >
            <form
              onSubmit={handleSavePayslipEdit}
              className="max-w-2xl w-full max-h-[92vh] overflow-y-auto bg-[#141B24] border border-slate-700 rounded-xl p-6 space-y-4 my-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h2 id="edit-slip-title" className="text-lg font-semibold text-slate-100">
                    Tinjau &amp; Edit Slip — {editingSlip.employeeName}
                  </h2>
                  <p className="text-xs font-mono text-slate-400">{editingSlip.slipNumber}</p>
                </div>
                <button
                  type="button"
                  aria-label="Tutup edit slip"
                  onClick={() => setEditingSlip(null)}
                  className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-700 text-slate-300 flex items-center justify-center"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Skema & Gaji Per Hari */}
              <div className="bg-[#0D1219] border border-slate-800 rounded-lg p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div>
                    <label htmlFor="slip-scheme" className="block text-xs text-slate-300 mb-1">
                      Skema Gaji
                    </label>
                    <select
                      id="slip-scheme"
                      value={editingSlip.salaryType}
                      onChange={(e) =>
                        setEditingSlip({
                          ...editingSlip,
                          salaryType: e.target.value as SalaryType,
                        })
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#141B24] border border-slate-700 text-xs text-slate-100"
                    >
                      <option value="monthly">Bulanan</option>
                      <option value="daily">Harian</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="slip-daily" className="block text-xs text-slate-300 mb-1">
                      Gaji Per Hari (Rp)
                    </label>
                    <input
                      id="slip-daily"
                      type="number"
                      min={0}
                      value={editingSlip.dailySalary}
                      onChange={(e) =>
                        setEditingSlip({ ...editingSlip, dailySalary: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#141B24] border border-slate-700 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="slip-present" className="block text-xs text-slate-300 mb-1">
                      Hari Hadir
                    </label>
                    <input
                      id="slip-present"
                      type="number"
                      min={0}
                      max={31}
                      value={editingSlip.presentDays}
                      onChange={(e) =>
                        setEditingSlip({ ...editingSlip, presentDays: Number(e.target.value) })
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#141B24] border border-slate-700 font-mono text-sm"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditingSlip({
                      ...editingSlip,
                      salaryType: 'daily',
                      baseSalary: Math.round(editingSlip.dailySalary * editingSlip.presentDays),
                    })
                  }
                  className="min-h-[34px] px-3 py-1 rounded-md border border-teal-700/70 bg-teal-950/30 text-xs font-medium text-[#2DD4BF] hover:bg-teal-950/60"
                >
                  Terapkan ke Gaji Pokok ({formatRupiah(editingSlip.dailySalary)} × {editingSlip.presentDays} hr ={' '}
                  {formatRupiah(editingSlip.dailySalary * editingSlip.presentDays)})
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                <div>
                  <label htmlFor="slip-base" className="block text-xs text-slate-300 mb-1">Gaji Pokok</label>
                  <input
                    id="slip-base"
                    type="number"
                    min={0}
                    value={editingSlip.baseSalary}
                    onChange={(e) => setEditingSlip({ ...editingSlip, baseSalary: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-bonus" className="block text-xs text-slate-300 mb-1">Bonus / Insentif</label>
                  <input
                    id="slip-bonus"
                    type="number"
                    min={0}
                    value={editingSlip.bonus}
                    onChange={(e) => setEditingSlip({ ...editingSlip, bonus: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-trans" className="block text-xs text-slate-300 mb-1">Tunjangan Transport</label>
                  <input
                    id="slip-trans"
                    type="number"
                    min={0}
                    value={editingSlip.allowanceTransport}
                    onChange={(e) =>
                      setEditingSlip({ ...editingSlip, allowanceTransport: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-meal" className="block text-xs text-slate-300 mb-1">Tunjangan Makan</label>
                  <input
                    id="slip-meal"
                    type="number"
                    min={0}
                    value={editingSlip.allowanceMeal}
                    onChange={(e) =>
                      setEditingSlip({ ...editingSlip, allowanceMeal: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-pos" className="block text-xs text-slate-300 mb-1">Tunjangan Jabatan</label>
                  <input
                    id="slip-pos"
                    type="number"
                    min={0}
                    value={editingSlip.allowancePosition}
                    onChange={(e) =>
                      setEditingSlip({ ...editingSlip, allowancePosition: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-ot" className="block text-xs text-slate-300 mb-1">Upah Lembur</label>
                  <input
                    id="slip-ot"
                    type="number"
                    min={0}
                    value={editingSlip.overtimePay}
                    onChange={(e) => setEditingSlip({ ...editingSlip, overtimePay: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-late" className="block text-xs text-slate-300 mb-1">Potongan Terlambat</label>
                  <input
                    id="slip-late"
                    type="number"
                    min={0}
                    value={editingSlip.deductionLate}
                    onChange={(e) => setEditingSlip({ ...editingSlip, deductionLate: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-alpha" className="block text-xs text-slate-300 mb-1">Potongan Alpha</label>
                  <input
                    id="slip-alpha"
                    type="number"
                    min={0}
                    value={editingSlip.deductionAlpha}
                    onChange={(e) => setEditingSlip({ ...editingSlip, deductionAlpha: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-bpjs-kes" className="block text-xs text-slate-300 mb-1">BPJS Kesehatan</label>
                  <input
                    id="slip-bpjs-kes"
                    type="number"
                    min={0}
                    value={editingSlip.deductionBpjsKes}
                    onChange={(e) =>
                      setEditingSlip({ ...editingSlip, deductionBpjsKes: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="slip-bpjs-tk" className="block text-xs text-slate-300 mb-1">BPJS Ketenagakerjaan</label>
                  <input
                    id="slip-bpjs-tk"
                    type="number"
                    min={0}
                    value={editingSlip.deductionBpjsTk}
                    onChange={(e) =>
                      setEditingSlip({ ...editingSlip, deductionBpjsTk: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="slip-pph" className="text-xs text-slate-300">
                      Pajak PPh 21
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingSlip.pph21Applied}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          setEditingSlip({
                            ...editingSlip,
                            pph21Applied: enabled,
                            deductionPph21: enabled
                              ? calculateSimpleMonthlyPph21(previewEarnings)
                              : 0,
                          });
                        }}
                        className="w-3.5 h-3.5 accent-[#14B8A6]"
                      />
                      <span>Kenakan PPh 21</span>
                    </label>
                  </div>
                  <input
                    id="slip-pph"
                    type="number"
                    min={0}
                    disabled={!editingSlip.pph21Applied}
                    value={editingSlip.pph21Applied ? editingSlip.deductionPph21 : 0}
                    onChange={(e) =>
                      setEditingSlip({ ...editingSlip, deductionPph21: Number(e.target.value) })
                    }
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono disabled:opacity-50"
                  />
                </div>
                <div>
                  <label htmlFor="slip-kasbon" className="block text-xs text-slate-300 mb-1">Potongan Kasbon</label>
                  <input
                    id="slip-kasbon"
                    type="number"
                    min={0}
                    value={editingSlip.deductionKasbon}
                    onChange={(e) => setEditingSlip({ ...editingSlip, deductionKasbon: Number(e.target.value) })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="slip-notes" className="block text-xs text-slate-300 mb-1">Catatan Slip Gaji</label>
                  <input
                    id="slip-notes"
                    type="text"
                    value={editingSlip.notes || ''}
                    onChange={(e) => setEditingSlip({ ...editingSlip, notes: e.target.value })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700"
                  />
                </div>
              </div>

              <div className="bg-[#0D1219] border border-slate-800 rounded-lg p-3.5 grid grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 block">Total Pendapatan</span>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    {formatRupiah(previewEarnings)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Total Potongan</span>
                  <span className="font-mono font-semibold text-rose-400 tabular-nums">
                    {formatRupiah(previewDeductions)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Gaji Bersih</span>
                  <span className="font-mono font-semibold text-[#2DD4BF] tabular-nums">
                    {formatRupiah(previewNet)}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSlip(null)}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-sm font-semibold hover:bg-[#2DD4BF]"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* MODAL: Konfigurasi Sistem Penggajian dari tab Penggajian */}
      {payrollConfigModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payroll-config-modal-title"
        >
          <div className="max-w-2xl w-full max-h-[90vh] overflow-y-auto bg-[#141B24] border border-slate-700 rounded-xl p-6 space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h2 id="payroll-config-modal-title" className="text-lg font-semibold text-slate-100">
                  Konfigurasi Sistem Penggajian
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Atur aktif/nonaktif PPh 21, BPJS, skema bulanan/harian, dan tarif lembur/keterlambatan
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup konfigurasi penggajian"
                onClick={() => setPayrollConfigModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <PayrollSettingsPanel
              compactHeader
              settings={settingsForm}
              onCancel={() => setPayrollConfigModalOpen(false)}
              onSaved={(updated, appliedToAll) => {
                setSettingsForm(updated);
                setPayrollWorkingDays(updated.defaultWorkingDays);
                onSettingsUpdated(updated);
                if (appliedToAll) loadEmployees();
                setPayrollConfigModalOpen(false);
                setPayrollBanner(
                  'Sistem penggajian diperbarui. Klik "Hitung Ulang Draft" untuk menerapkan ke slip gaji berstatus Draft.',
                );
              }}
            />
          </div>
        </div>
      )}

      <PayslipModal payslip={previewSlip} onClose={() => setPreviewSlip(null)} />
    </div>
  );
}
