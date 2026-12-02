import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Clock3, Trash2 } from 'lucide-react';
import { deleteShiftSchedule, fetchEmployees, fetchShiftSchedules, saveShiftSchedule } from '../lib/api';
import type { EmployeeProfile, ShiftScheduleRecord, ShiftType } from '../shared/types';

function jakartaDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

export function ShiftSchedulePanel() {
  const today = jakartaDate();
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [schedules, setSchedules] = useState<ShiftScheduleRecord[]>([]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [employeeId, setEmployeeId] = useState('');
  const [workDate, setWorkDate] = useState(today);
  const [shiftType, setShiftType] = useState<ShiftType>('pagi');
  const [shiftStart, setShiftStart] = useState('08:00');
  const [shiftEnd, setShiftEnd] = useState('17:00');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const activeEmployees = useMemo(
    () => employees.filter((employee) => employee.isActive && employee.role === 'employee')
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')),
    [employees],
  );

  async function loadSchedules(selectedMonth = month) {
    setLoading(true);
    setError(null);
    try {
      const [employeeResult, scheduleResult] = await Promise.all([
        fetchEmployees(),
        fetchShiftSchedules(selectedMonth),
      ]);
      setEmployees(employeeResult.employees);
      setSchedules(scheduleResult.schedules);
      if (!employeeId && employeeResult.employees.length) {
        const first = employeeResult.employees.find((employee) => employee.isActive && employee.role === 'employee');
        if (first) setEmployeeId(String(first.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Jadwal gagal dimuat.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadSchedules(month); }, [month]);

  useEffect(() => {
    if (shiftType === 'pagi') {
      setShiftStart('08:00');
      setShiftEnd('17:00');
    } else if (shiftType === 'siang') {
      setShiftStart('13:00');
      setShiftEnd('22:00');
    }
  }, [shiftType]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!employeeId || !workDate) {
      setError('Pilih karyawan dan tanggal terlebih dahulu.');
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await saveShiftSchedule({
        employeeId: Number(employeeId),
        workDate,
        shiftType,
        shiftStart,
        shiftEnd,
        notes: notes.trim(),
      });
      const selectedMonth = workDate.slice(0, 7);
      setMonth(selectedMonth);
      await loadSchedules(selectedMonth);
      setMessage('Jadwal karyawan berhasil disimpan.');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Jadwal gagal disimpan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(schedule: ShiftScheduleRecord) {
    if (!window.confirm(`Hapus jadwal ${schedule.employeeName} tanggal ${schedule.workDate}?`)) return;
    setError(null);
    setMessage(null);
    try {
      await deleteShiftSchedule(schedule.id);
      setSchedules((current) => current.filter((item) => item.id !== schedule.id));
      setMessage('Jadwal berhasil dihapus.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Jadwal gagal dihapus.');
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-100">Jadwal Hari Kerja &amp; Shift</h1>
        <p className="mt-1 text-sm text-slate-400">
          Atur shift pagi, shift siang, atau libur untuk setiap karyawan berdasarkan tanggal.
          Jadwal ini menjadi acuan jam keterlambatan dan pembatasan absen pada hari libur karyawan.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
        <form onSubmit={handleSave} className="xl:col-span-2 bg-[#141B24] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#2DD4BF]" />
            <h2 className="font-semibold text-slate-100">Buat / Ubah Jadwal</h2>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="schedule-employee" className="text-sm text-slate-300">Karyawan</label>
            <select id="schedule-employee" required value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 text-sm">
              <option value="">Pilih karyawan</option>
              {activeEmployees.map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.nik}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="schedule-date" className="text-sm text-slate-300">Tanggal kerja</label>
            <input id="schedule-date" type="date" required value={workDate}
              onChange={(event) => setWorkDate(event.target.value)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 text-sm font-mono" />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="schedule-type" className="text-sm text-slate-300">Jenis jadwal</label>
            <select id="schedule-type" value={shiftType} onChange={(event) => setShiftType(event.target.value as ShiftType)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 text-sm">
              <option value="pagi">Shift Pagi</option>
              <option value="siang">Shift Siang</option>
              <option value="libur">Libur</option>
            </select>
          </div>

          {shiftType !== 'libur' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="schedule-start" className="text-sm text-slate-300">Jam masuk</label>
                <input id="schedule-start" type="time" required value={shiftStart} onChange={(event) => setShiftStart(event.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="schedule-end" className="text-sm text-slate-300">Jam pulang</label>
                <input id="schedule-end" type="time" required value={shiftEnd} onChange={(event) => setShiftEnd(event.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 font-mono" />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="schedule-notes" className="text-sm text-slate-300">Catatan (opsional)</label>
            <input id="schedule-notes" value={notes} maxLength={240} onChange={(event) => setNotes(event.target.value)}
              placeholder="Contoh: rotasi mingguan / libur pengganti"
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 text-sm" />
          </div>

          {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
          {message && <p className="text-sm text-emerald-300" role="status">{message}</p>}
          <button type="submit" disabled={saving || activeEmployees.length === 0}
            className="w-full min-h-[44px] rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm disabled:opacity-50">
            {saving ? 'Menyimpan...' : 'Simpan Jadwal'}
          </button>
          <p className="text-xs text-slate-500">Jika karyawan dan tanggal yang sama sudah memiliki jadwal, data lama akan diperbarui.</p>
        </form>

        <div className="xl:col-span-3 bg-[#141B24] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-100">Daftar Jadwal</h2>
              <p className="text-xs text-slate-400 mt-1">Jadwal semua karyawan pada bulan terpilih.</p>
            </div>
            <input aria-label="Pilih bulan jadwal" type="month" value={month} onChange={(event) => setMonth(event.target.value)}
              className="min-h-[40px] px-3 rounded-lg bg-[#0D1219] border border-slate-700 text-sm font-mono" />
          </div>

          {loading ? <p className="text-sm text-slate-400 py-8 text-center">Memuat jadwal...</p> :
            schedules.length === 0 ? <div className="py-10 text-center text-sm text-slate-400">Belum ada jadwal pada bulan ini.</div> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-slate-400 border-b border-slate-800">
                    <th className="py-3 pr-3">Tanggal</th><th className="py-3 pr-3">Karyawan</th>
                    <th className="py-3 pr-3">Shift</th><th className="py-3 pr-3">Jam</th><th className="py-3">Aksi</th>
                  </tr></thead>
                  <tbody className="divide-y divide-slate-800">
                    {schedules.map((schedule) => (
                      <tr key={schedule.id}>
                        <td className="py-3 pr-3 font-mono text-xs whitespace-nowrap">{schedule.workDate}</td>
                        <td className="py-3 pr-3 min-w-[150px]">
                          <div className="text-slate-100">{schedule.employeeName}</div>
                          <div className="text-xs text-slate-500">{schedule.employeeNik}</div>
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <span className={schedule.isDayOff ? 'text-amber-300' : 'text-[#2DD4BF]'}>{schedule.shiftName}</span>
                        </td>
                        <td className="py-3 pr-3 font-mono text-xs whitespace-nowrap">
                          {schedule.isDayOff ? '—' : `${schedule.shiftStart}–${schedule.shiftEnd}`}
                        </td>
                        <td className="py-3">
                          <button type="button" onClick={() => void handleDelete(schedule)} title="Hapus jadwal"
                            className="min-h-[34px] min-w-[34px] rounded-md border border-slate-700 text-rose-300 hover:bg-rose-950/40">
                            <Trash2 className="w-4 h-4 mx-auto" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          <div className="pt-3 border-t border-slate-800 flex items-center gap-2 text-xs text-slate-500">
            <Clock3 className="w-4 h-4" /> Jadwal shift pagi/siang yang ditetapkan akan dipakai untuk menghitung keterlambatan.
          </div>
        </div>
      </div>
    </section>
  );
}
