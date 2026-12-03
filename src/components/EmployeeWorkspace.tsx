import {
  Bell,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  LogOut,
  MapPin,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  downloadAuthenticatedBlob,
  fetchAttendanceRecords,
  fetchLeaveRequests,
  fetchNotifications,
  fetchPayslips,
  fetchTodayAttendance,
  markNotificationRead,
  submitLeaveRequest,
} from '../lib/api';
import { formatRupiah } from '../shared/payroll';
import type {
  AttendanceRecord,
  CompanySettings,
  EmployeeProfile,
  LeaveRequestRecord,
  NotificationRecord,
  PayslipRecord,
  RequiredPhotoMode,
} from '../shared/types';
import { CameraAttendanceCard } from './CameraAttendanceCard';
import { ConsentModal } from './ConsentModal';
import { PayslipModal } from './PayslipModal';
import { StatusLabel } from './StatusLabel';

type EmployeeTab = 'absen' | 'riwayat' | 'izin' | 'gaji' | 'profil';

interface EmployeeWorkspaceProps {
  user: EmployeeProfile;
  settings: CompanySettings;
  effectivePhotoMode: RequiredPhotoMode;
  onUserUpdated: (user: EmployeeProfile) => void;
  onLogout: () => void;
}

export function EmployeeWorkspace({
  user,
  settings,
  effectivePhotoMode,
  onUserUpdated,
  onLogout,
}: EmployeeWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<EmployeeTab>('absen');
  const companyInitials =
    settings.companyName.trim().toLowerCase() === 'tangcity mall'
      ? 'TC'
      : settings.companyName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'HR';

  // Today state
  const [serverDate, setServerDate] = useState<string>('');
  const [serverTime, setServerTime] = useState<string>('');
  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [holidayNote, setHolidayNote] = useState<string | null>(null);
  const [todayShiftSchedule, setTodayShiftSchedule] = useState<{
    shiftName: string; shiftStart: string; shiftEnd: string; isDayOff: boolean; notes: string | null;
  } | null>(null);
  const [todayLoading, setTodayLoading] = useState(true);
  const [todayError, setTodayError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [showConsentModal, setShowConsentModal] = useState(false);

  // Notifications
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  // History state
  const [selectedMonth, setSelectedMonth] = useState<string>(
    new Date().toISOString().slice(0, 7),
  );
  const [historyRecords, setHistoryRecords] = useState<AttendanceRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  // Leave state
  const [leaves, setLeaves] = useState<LeaveRequestRecord[]>([]);
  const [leavesLoading, setLeavesLoading] = useState(false);
  const [leaveType, setLeaveType] = useState<'Izin' | 'Sakit' | 'Cuti'>('Izin');
  const [startDate, setStartDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>();
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);
  const [leaveFeedback, setLeaveFeedback] = useState<string | null>(null);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  // Payslip state
  const [payslips, setPayslips] = useState<PayslipRecord[]>([]);
  const [payslipsLoading, setPayslipsLoading] = useState(false);
  const [payslipMonthFilter, setPayslipMonthFilter] = useState('');
  const [selectedPayslip, setSelectedPayslip] = useState<PayslipRecord | null>(null);

  const loadToday = useCallback(async () => {
    setTodayLoading(true);
    setTodayError(null);
    try {
      const [todayRes, notifRes] = await Promise.all([
        fetchTodayAttendance(),
        fetchNotifications(),
      ]);
      setServerDate(todayRes.serverDate);
      setServerTime(todayRes.serverTimeHHMM);
      setTodayRecord(todayRes.todayRecord);
      setHolidayNote(todayRes.holiday ? todayRes.holiday.description : null);
      setTodayShiftSchedule(todayRes.shiftSchedule);
      setNotifications(notifRes.notifications);
    } catch (err) {
      setTodayError(err instanceof Error ? err.message : 'Gagal memuat status absensi hari ini.');
    } finally {
      setTodayLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetchAttendanceRecords({ month: selectedMonth });
      setHistoryRecords(res.records);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Gagal memuat riwayat absensi.');
    } finally {
      setHistoryLoading(false);
    }
  }, [selectedMonth]);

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
    setPayslipsLoading(true);
    try {
      const res = await fetchPayslips(payslipMonthFilter || undefined);
      setPayslips(res.payslips);
    } finally {
      setPayslipsLoading(false);
    }
  }, [payslipMonthFilter]);

  useEffect(() => {
    loadToday();
  }, [loadToday]);

  useEffect(() => {
    if (activeTab === 'riwayat') loadHistory();
    else if (activeTab === 'izin') loadLeaves();
    else if (activeTab === 'gaji') loadPayslips();
  }, [activeTab, loadHistory, loadLeaves, loadPayslips]);

  function handleAttachmentChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setAttachmentDataUrl(undefined);
      setAttachmentName(undefined);
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setLeaveError('Ukuran lampiran maksimal 3 MB.');
      return;
    }
    setLeaveError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachmentDataUrl(reader.result);
        setAttachmentName(file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitLeave(e: FormEvent) {
    e.preventDefault();
    setLeaveSubmitting(true);
    setLeaveFeedback(null);
    setLeaveError(null);
    try {
      const res = await submitLeaveRequest({
        leaveType,
        startDate,
        endDate,
        reason,
        attachmentDataUrl,
        attachmentName,
      });
      setLeaves((prev) => [res.leave, ...prev]);
      setReason('');
      setAttachmentDataUrl(undefined);
      setAttachmentName(undefined);
      setLeaveFeedback('Pengajuan berhasil dikirim dan menunggu persetujuan HRD.');
    } catch (err) {
      setLeaveError(err instanceof Error ? err.message : 'Gagal mengirim pengajuan.');
    } finally {
      setLeaveSubmitting(false);
    }
  }

  async function handleMarkNotifRead(id: number) {
    await markNotificationRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    );
  }

  const navItems: Array<{ id: EmployeeTab; label: string; icon: typeof Camera }> = [
    { id: 'absen', label: 'Absen', icon: Camera },
    { id: 'riwayat', label: 'Riwayat', icon: CalendarDays },
    { id: 'izin', label: 'Izin/Cuti', icon: FileText },
    { id: 'gaji', label: 'Slip Gaji', icon: Download },
    { id: 'profil', label: 'Profil', icon: User },
  ];

  const historySummary = historyRecords.reduce(
    (acc, r) => {
      if (r.status === 'Hadir') acc.hadir += 1;
      else if (r.status === 'Terlambat') acc.terlambat += 1;
      else if (r.status === 'Alpha') acc.alpha += 1;
      else acc.izin += 1;
      return acc;
    },
    { hadir: 0, terlambat: 0, izin: 0, alpha: 0 },
  );

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen bg-[#0D1219] text-[#F1F5F9] flex flex-col lg:flex-row">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#141B24] border-r border-slate-800 p-5 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-lg bg-[#14B8A6] text-[#042F2E] font-display font-bold text-base flex items-center justify-center shrink-0">
              {companyInitials}
            </div>
            <span className="font-display font-bold text-lg text-slate-100 whitespace-nowrap">
              {settings.companyName}
            </span>
          </div>

          <nav className="space-y-1" aria-label="Navigasi Karyawan">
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
            <p className="text-xs font-mono text-slate-400 truncate">
              {user.nik} · {user.division}
            </p>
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

      {/* Mobile Top Bar (<=52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-[#141B24]/95 backdrop-blur-md border-b border-slate-800 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-[#14B8A6] text-[#042F2E] font-display font-bold text-xs flex items-center justify-center shrink-0">
            {companyInitials}
          </div>
          <span className="font-display font-semibold text-sm text-slate-100 truncate">
            {user.fullName}
          </span>
        </div>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Keluar dari akun"
          className="min-h-[40px] px-2.5 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Keluar</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:pl-64 pb-20 lg:pb-10">
        <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {activeTab === 'absen' && (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-100">
                    Absensi Harian
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                    {(todayShiftSchedule?.shiftName || user.shiftName)} ({todayShiftSchedule && !todayShiftSchedule.isDayOff ? `${todayShiftSchedule.shiftStart}–${todayShiftSchedule.shiftEnd}` : `${user.shiftStart}–${user.shiftEnd}`}) · Tol. {settings.lateToleranceMinutes} mnt
                  </p>
                </div>
                <div className="bg-[#141B24] border border-slate-800 rounded-lg px-3 py-2 flex items-center gap-2 shrink-0">
                  <Clock className="w-4 h-4 text-[#2DD4BF] hidden sm:block" aria-hidden="true" />
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400 font-mono">{serverDate || '...'}</div>
                    <div className="text-sm sm:text-base font-mono font-semibold text-slate-100 tabular-nums">
                      {serverTime ? `${serverTime} WIB` : '--:--'}
                    </div>
                  </div>
                </div>
              </div>

              {!user.consentAcceptedAt && (
                <div className="bg-[#141B24] border border-amber-700/60 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm text-amber-200">
                    Setujui kebijakan penggunaan foto kamera &amp; lokasi GPS sebelum absen pertama.
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowConsentModal(true)}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-xs sm:text-sm font-semibold hover:bg-[#2DD4BF] whitespace-nowrap shrink-0"
                  >
                    Baca &amp; Setujui
                  </button>
                </div>
              )}

              {holidayNote && (
                <div className="bg-[#141B24] border border-sky-800/60 rounded-xl p-4 text-sm text-sky-300">
                  Hari Libur Perusahaan: <strong>{holidayNote}</strong>
                  {todayShiftSchedule && !todayShiftSchedule.isDayOff && <span className="block mt-1 text-xs">Anda tetap dijadwalkan masuk hari ini.</span>}
                </div>
              )}
              {todayShiftSchedule?.isDayOff && (
                <div className="bg-[#141B24] border border-amber-700/60 rounded-xl p-4 text-sm text-amber-200">
                  Anda dijadwalkan <strong>LIBUR</strong> hari ini.
                  {todayShiftSchedule.notes && <span className="block mt-1 text-xs text-amber-100/80">{todayShiftSchedule.notes}</span>}
                </div>
              )}

              {actionBanner && (
                <div
                  role="status"
                  className="bg-emerald-950/40 border border-emerald-700/60 rounded-xl p-4 flex items-start gap-3 text-sm text-emerald-300"
                >
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{actionBanner}</span>
                </div>
              )}

              {todayLoading ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
                  Memuat status kehadiran hari ini...
                </div>
              ) : todayError ? (
                <div className="bg-rose-950/40 border border-rose-800/60 rounded-xl p-5 text-sm text-rose-300 space-y-3">
                  <p>{todayError}</p>
                  <button
                    type="button"
                    onClick={loadToday}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-rose-900/50 text-rose-100 text-xs font-medium"
                  >
                    Coba Muat Ulang
                  </button>
                </div>
              ) : (
                <>
                  {/* Status Hari Ini */}
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-3 sm:p-4">
                      <span className="text-[11px] sm:text-xs text-slate-400 block">Status</span>
                      <div className="mt-1">
                        {todayRecord ? (
                          <StatusLabel value={todayRecord.status} />
                        ) : (
                          <span className="text-xs sm:text-sm font-medium text-slate-300">Belum Absen</span>
                        )}
                      </div>
                    </div>
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-3 sm:p-4">
                      <span className="text-[11px] sm:text-xs text-slate-400 block">Masuk</span>
                      <span className="font-mono text-sm sm:text-lg font-semibold text-slate-100 tabular-nums mt-1 block">
                        {todayRecord?.checkInAt ? todayRecord.checkInAt.slice(11, 16) : '--:--'}
                      </span>
                    </div>
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-3 sm:p-4">
                      <span className="text-[11px] sm:text-xs text-slate-400 block">Pulang</span>
                      <span className="font-mono text-sm sm:text-lg font-semibold text-slate-100 tabular-nums mt-1 block">
                        {todayRecord?.checkOutAt ? todayRecord.checkOutAt.slice(11, 16) : '--:--'}
                      </span>
                    </div>
                  </div>

                  {/* Aksi Kamera Masuk / Pulang */}
                  {(todayShiftSchedule?.isDayOff || (holidayNote && !todayShiftSchedule)) ? (
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-center space-y-2">
                      <CalendarDays className="w-8 h-8 text-amber-300 mx-auto" aria-hidden="true" />
                      <h2 className="text-base font-semibold text-slate-100">Tidak Ada Jadwal Masuk</h2>
                      <p className="text-sm text-slate-400">Absensi dinonaktifkan karena Anda sedang libur.</p>
                    </div>
                  ) : !todayRecord || !todayRecord.checkInAt ? (
                    <CameraAttendanceCard
                      actionType="check-in"
                      requiredPhotoMode={effectivePhotoMode}
                      settings={settings}
                      consentAccepted={Boolean(user.consentAcceptedAt)}
                      onRequireConsent={() => setShowConsentModal(true)}
                      onSuccess={(record, msg) => {
                        setTodayRecord(record);
                        setActionBanner(msg);
                      }}
                    />
                  ) : !todayRecord.checkOutAt &&
                    ['Hadir', 'Terlambat'].includes(todayRecord.status) ? (
                    <CameraAttendanceCard
                      actionType="check-out"
                      requiredPhotoMode={effectivePhotoMode}
                      settings={settings}
                      consentAccepted={Boolean(user.consentAcceptedAt)}
                      onRequireConsent={() => setShowConsentModal(true)}
                      onSuccess={(record, msg) => {
                        setTodayRecord(record);
                        setActionBanner(msg);
                      }}
                    />
                  ) : (
                    <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-center space-y-2">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" aria-hidden="true" />
                      <h2 className="text-base font-semibold text-slate-100">
                        Absensi Hari Ini Selesai
                      </h2>
                      <p className="text-sm text-slate-400">
                        Anda sudah mencatat kehadiran untuk tanggal {serverDate}. Lihat detailnya di tab Riwayat.
                      </p>
                    </div>
                  )}
                </>
              )}

              {/* Notifikasi Terbaru */}
              <section className="bg-[#141B24] border border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
                    <span>Notifikasi ({unreadCount} belum dibaca)</span>
                  </h2>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-sm text-slate-400">Belum ada notifikasi baru.</p>
                ) : (
                  <ul className="divide-y divide-slate-800">
                    {notifications.slice(0, 5).map((n) => (
                      <li key={n.id} className="py-3 flex items-start justify-between gap-3">
                        <div>
                          <p className={`text-sm font-medium ${n.isRead ? 'text-slate-300' : 'text-slate-100'}`}>
                            {n.title}
                          </p>
                          <p className="text-xs text-slate-400 mt-0.5">{n.message}</p>
                        </div>
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkNotifRead(n.id)}
                            className="min-h-[36px] px-2.5 text-xs text-[#2DD4BF] hover:underline shrink-0"
                          >
                            Tandai dibaca
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          {activeTab === 'riwayat' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-100">Riwayat Absensi</h1>
                  <p className="text-sm text-slate-400">Filter catatan kehadiran per bulan</p>
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="emp-month-filter" className="text-xs text-slate-400">
                    Bulan:
                  </label>
                  <input
                    id="emp-month-filter"
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="min-h-[42px] px-3 py-1.5 rounded-lg bg-[#141B24] border border-slate-700 text-sm text-slate-100 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-3.5">
                  <span className="text-xs text-slate-400">Hadir</span>
                  <div className="text-xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                    {historySummary.hadir}
                  </div>
                </div>
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-3.5">
                  <span className="text-xs text-slate-400">Terlambat</span>
                  <div className="text-xl font-bold font-mono tabular-nums text-amber-400 mt-1">
                    {historySummary.terlambat}
                  </div>
                </div>
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-3.5">
                  <span className="text-xs text-slate-400">Izin / Sakit / Cuti</span>
                  <div className="text-xl font-bold font-mono tabular-nums text-sky-400 mt-1">
                    {historySummary.izin}
                  </div>
                </div>
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-3.5">
                  <span className="text-xs text-slate-400">Alpha</span>
                  <div className="text-xl font-bold font-mono tabular-nums text-rose-400 mt-1">
                    {historySummary.alpha}
                  </div>
                </div>
              </div>

              {historyLoading ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
                  Memuat data absensi bulan {selectedMonth}...
                </div>
              ) : historyError ? (
                <div className="bg-rose-950/40 border border-rose-800/60 rounded-xl p-5 text-sm text-rose-300">
                  {historyError}
                </div>
              ) : historyRecords.length === 0 ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
                  Belum ada catatan absensi pada periode {selectedMonth}.
                </div>
              ) : (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-[#0D1219] border-b border-slate-800 text-xs text-slate-400">
                        <tr>
                          <th className="py-3 px-4 font-medium">Tanggal</th>
                          <th className="py-3 px-4 font-medium">Masuk</th>
                          <th className="py-3 px-4 font-medium">Pulang</th>
                          <th className="py-3 px-4 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium">Verifikasi</th>
                          <th className="py-3 px-4 font-medium">Foto &amp; Lokasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {historyRecords.map((rec) => (
                          <tr key={rec.id} className="hover:bg-slate-800/30">
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                              {rec.workDate}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-300">
                              {rec.checkInAt ? rec.checkInAt.slice(11, 16) : '-'}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-300">
                              {rec.checkOutAt ? rec.checkOutAt.slice(11, 16) : '-'}
                            </td>
                            <td className="py-3 px-4">
                              <StatusLabel value={rec.status} />
                            </td>
                            <td className="py-3 px-4">
                              <StatusLabel value={rec.verificationStatus} />
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                {rec.checkInPhotoUrl && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewPhotoUrl(rec.checkInPhotoUrl)}
                                    className="text-xs text-[#2DD4BF] hover:underline whitespace-nowrap"
                                  >
                                    Lihat Foto
                                  </button>
                                )}
                                {rec.checkInLat !== null && rec.checkInLng !== null && (
                                  <a
                                    href={`https://maps.google.com/?q=${rec.checkInLat},${rec.checkInLng}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{rec.checkInDistanceM ?? 0} m</span>
                                  </a>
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

          {activeTab === 'izin' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 bg-[#141B24] border border-slate-800 rounded-xl p-5 space-y-4">
                <h1 className="text-lg font-semibold text-slate-100">
                  Ajukan Izin, Sakit, atau Cuti
                </h1>
                <form onSubmit={handleSubmitLeave} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="leave-type" className="block text-sm text-slate-200">
                      Jenis Pengajuan
                    </label>
                    <select
                      id="leave-type"
                      value={leaveType}
                      onChange={(e) => setLeaveType(e.target.value as 'Izin' | 'Sakit' | 'Cuti')}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
                    >
                      <option value="Izin">Izin</option>
                      <option value="Sakit">Sakit</option>
                      <option value="Cuti">Cuti</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="leave-start" className="block text-sm text-slate-200">
                        Tanggal Mulai
                      </label>
                      <input
                        id="leave-start"
                        type="date"
                        required
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="leave-end" className="block text-sm text-slate-200">
                        Tanggal Selesai
                      </label>
                      <input
                        id="leave-end"
                        type="date"
                        required
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="leave-reason" className="block text-sm text-slate-200">
                      Alasan / Keterangan
                    </label>
                    <textarea
                      id="leave-reason"
                      rows={3}
                      required
                      minLength={5}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Jelaskan alasan pengajuan Anda..."
                      className="w-full px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 placeholder:text-slate-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="leave-attachment" className="block text-sm text-slate-200">
                      Lampiran Surat/Bukti (Opsional, PDF/JPG/PNG maks. 3MB)
                    </label>
                    <label
                      htmlFor="leave-attachment"
                      className="min-h-[44px] px-3.5 py-2.5 rounded-lg border border-dashed border-slate-700 bg-[#0D1219] text-xs text-slate-300 flex items-center gap-2 hover:border-[#14B8A6]"
                    >
                      <Upload className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
                      <span className="truncate">
                        {attachmentName ? attachmentName : 'Pilih berkas lampiran...'}
                      </span>
                    </label>
                    <input
                      id="leave-attachment"
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      onChange={handleAttachmentChange}
                      className="sr-only"
                    />
                  </div>

                  {leaveError && (
                    <p className="text-sm text-rose-400" role="alert">
                      {leaveError}
                    </p>
                  )}
                  {leaveFeedback && (
                    <p className="text-sm text-emerald-400" role="status">
                      {leaveFeedback}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={leaveSubmitting}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] disabled:opacity-50"
                  >
                    {leaveSubmitting ? 'Mengirim...' : 'Kirim Pengajuan'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 bg-[#141B24] border border-slate-800 rounded-xl p-5 space-y-4">
                <h2 className="text-lg font-semibold text-slate-100">
                  Daftar Pengajuan Saya
                </h2>
                {leavesLoading ? (
                  <p className="text-sm text-slate-400">Memuat pengajuan...</p>
                ) : leaves.length === 0 ? (
                  <p className="text-sm text-slate-400">Belum ada pengajuan izin, sakit, atau cuti.</p>
                ) : (
                  <div className="divide-y divide-slate-800">
                    {leaves.map((lv) => (
                      <div key={lv.id} className="py-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                            <span>{lv.leaveType}</span>
                            <span className="text-slate-500">·</span>
                            <span className="font-mono text-xs text-slate-400">
                              {lv.startDate} s.d. {lv.endDate}
                            </span>
                          </div>
                          <StatusLabel value={lv.status} />
                        </div>
                        <p className="text-sm text-slate-300">{lv.reason}</p>
                        {lv.reviewNote && (
                          <p className="text-xs text-slate-400">Catatan HRD: {lv.reviewNote}</p>
                        )}
                        {lv.attachmentUrl && (
                          <a
                            href={lv.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#2DD4BF] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Lihat Lampiran ({lv.attachmentName || 'Berkas'})</span>
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === 'gaji' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-100">Slip Gaji Saya</h1>
                  <p className="text-sm text-slate-400">
                    Unduh slip gaji resmi berformat PDF untuk periode yang telah diterbitkan
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="emp-payslip-period" className="text-xs text-slate-400">
                    Filter Bulan:
                  </label>
                  <input
                    id="emp-payslip-period"
                    type="month"
                    value={payslipMonthFilter}
                    onChange={(e) => setPayslipMonthFilter(e.target.value)}
                    className="min-h-[42px] px-3 py-1.5 rounded-lg bg-[#141B24] border border-slate-700 text-sm text-slate-100 font-mono"
                  />
                  {payslipMonthFilter && (
                    <button
                      type="button"
                      onClick={() => setPayslipMonthFilter('')}
                      className="min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Semua
                    </button>
                  )}
                </div>
              </div>

              {payslipsLoading ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
                  Memuat daftar slip gaji...
                </div>
              ) : payslips.length === 0 ? (
                <div className="bg-[#141B24] border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
                  Belum ada slip gaji yang diterbitkan untuk filter periode ini.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {payslips.map((slip) => (
                    <div
                      key={slip.id}
                      className="bg-[#141B24] border border-slate-800 rounded-xl p-5 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-mono text-slate-400">{slip.slipNumber}</p>
                          <h2 className="text-lg font-semibold text-slate-100 mt-0.5">
                            Periode {slip.period}
                          </h2>
                        </div>
                        <StatusLabel value={slip.status} />
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-sm bg-[#0D1219] border border-slate-800 rounded-lg p-3">
                        <div>
                          <span className="text-xs text-slate-400 block">Total Pendapatan</span>
                          <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                            {formatRupiah(slip.totalEarnings)}
                          </span>
                        </div>
                        <div>
                          <span className="text-xs text-slate-400 block">Gaji Bersih</span>
                          <span className="font-mono font-semibold text-[#2DD4BF] tabular-nums">
                            {formatRupiah(slip.netSalary)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedPayslip(slip)}
                          className="min-h-[42px] flex-1 px-3 py-2 rounded-lg border border-slate-700 bg-[#1A2330] text-slate-200 text-sm font-medium hover:bg-slate-800"
                        >
                          Lihat Rincian
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedBlob(
                              `/api/payslips/${slip.id}/pdf`,
                              `slip-gaji-${slip.slipNumber}.pdf`,
                            )
                          }
                          className="min-h-[42px] px-4 py-2 rounded-lg bg-[#14B8A6] text-[#042F2E] text-sm font-semibold hover:bg-[#2DD4BF] inline-flex items-center gap-2"
                        >
                          <Download className="w-4 h-4" aria-hidden="true" />
                          <span>PDF</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'profil' && (
            <section className="bg-[#141B24] border border-slate-800 rounded-xl p-6 space-y-5 max-w-2xl">
              <div>
                <h1 className="text-xl font-bold text-slate-100">Profil Karyawan</h1>
                <p className="text-sm text-slate-400 mt-0.5">
                  Informasi kepegawaian dan kebijakan absensi akun Anda
                </p>
              </div>
              <dl className="divide-y divide-slate-800 text-sm">
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-400">Nama Lengkap</dt>
                  <dd className="font-medium text-slate-100">{user.fullName}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-400">NIK</dt>
                  <dd className="font-mono text-slate-100">{user.nik}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-400">Email</dt>
                  <dd className="text-slate-100">{user.email}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-400">Divisi / Jabatan</dt>
                  <dd className="text-slate-100">
                    {user.division} — {user.position}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-400">Jadwal Shift</dt>
                  <dd className="font-mono text-slate-100">
                    {user.shiftName} ({user.shiftStart} – {user.shiftEnd})
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-400">Mode Foto Wajib</dt>
                  <dd className="text-slate-100">
                    {effectivePhotoMode === 'selfie'
                      ? 'Mode A (Selfie Kamera Depan)'
                      : effectivePhotoMode === 'location'
                        ? 'Mode B (Foto Lokasi Kamera Belakang)'
                        : 'Bebas (Selfie / Lokasi)'}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-400">Skema Gaji &amp; Tarif Harian</dt>
                  <dd className="font-mono text-slate-100 tabular-nums">
                    {user.salaryType === 'daily' ? 'Harian' : 'Bulanan'} · {formatRupiah(user.dailySalary)} / hari
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-slate-400">Persetujuan Data Foto &amp; GPS</dt>
                  <dd className="text-slate-100">
                    {user.consentAcceptedAt
                      ? `Disetujui (${user.consentAcceptedAt.slice(0, 10)})`
                      : 'Belum disetujui'}
                  </dd>
                </div>
              </dl>
            </section>
          )}
        </div>
      </main>

      {/* Bottom Tab Bar Mobile (<= 60px) */}
      <nav
        aria-label="Navigasi Bawah Karyawan"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] bg-[#141B24]/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-5"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-[#2DD4BF]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modal Preview Foto Riwayat */}
      {previewPhotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto absensi"
        >
          <div className="max-w-lg w-full bg-[#141B24] border border-slate-700 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Foto Absensi Tersimpan</h3>
              <button
                type="button"
                aria-label="Tutup foto"
                onClick={() => setPreviewPhotoUrl(null)}
                className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={previewPhotoUrl}
              alt="Foto absensi karyawan"
              className="w-full rounded-lg border border-slate-800 object-contain max-h-[70vh]"
            />
          </div>
        </div>
      )}

      <ConsentModal
        open={showConsentModal}
        onAccepted={(acceptedAt) => {
          setShowConsentModal(false);
          onUserUpdated({ ...user, consentAcceptedAt: acceptedAt });
        }}
      />

      <PayslipModal
        payslip={selectedPayslip}
        onClose={() => setSelectedPayslip(null)}
      />
    </div>
  );
}
