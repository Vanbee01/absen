import { useEffect, useState, type FormEvent } from 'react';
import { updateCompanySettings } from '../lib/api';
import type { CompanySettings, SalaryType } from '../shared/types';

interface PayrollSettingsPanelProps {
  settings: CompanySettings;
  onSaved: (updated: CompanySettings, appliedToAll: boolean) => void;
  onCancel?: () => void;
  compactHeader?: boolean;
}

export function PayrollSettingsPanel({
  settings,
  onSaved,
  onCancel,
  compactHeader = false,
}: PayrollSettingsPanelProps) {
  const [payrollMode, setPayrollMode] = useState<SalaryType>(settings.payrollMode);
  const [defaultWorkingDays, setDefaultWorkingDays] = useState(
    settings.defaultWorkingDays,
  );
  const [pph21Enabled, setPph21Enabled] = useState(settings.pph21Enabled);
  const [bpjsEnabled, setBpjsEnabled] = useState(settings.bpjsEnabled);
  const [bpjsKesPercent, setBpjsKesPercent] = useState(
    Number((settings.bpjsKesRate * 100).toFixed(2)),
  );
  const [bpjsTkPercent, setBpjsTkPercent] = useState(
    Number((settings.bpjsTkRate * 100).toFixed(2)),
  );
  const [lateDeductionPerMinute, setLateDeductionPerMinute] = useState(
    settings.lateDeductionPerMinute,
  );
  const [overtimeMultiplier, setOvertimeMultiplier] = useState(
    settings.overtimeMultiplier,
  );
  const [applyToAll, setApplyToAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setPayrollMode(settings.payrollMode);
    setDefaultWorkingDays(settings.defaultWorkingDays);
    setPph21Enabled(settings.pph21Enabled);
    setBpjsEnabled(settings.bpjsEnabled);
    setBpjsKesPercent(Number((settings.bpjsKesRate * 100).toFixed(2)));
    setBpjsTkPercent(Number((settings.bpjsTkRate * 100).toFixed(2)));
    setLateDeductionPerMinute(settings.lateDeductionPerMinute);
    setOvertimeMultiplier(settings.overtimeMultiplier);
  }, [settings]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await updateCompanySettings({
        companyName: settings.companyName,
        companyAddress: settings.companyAddress,
        workStart: settings.workStart,
        workEnd: settings.workEnd,
        lateToleranceMinutes: settings.lateToleranceMinutes,
        officeLat: settings.officeLat,
        officeLng: settings.officeLng,
        geofenceRadiusMeters: settings.geofenceRadiusMeters,
        divisionPhotoModes: settings.divisionPhotoModes,
        payrollMode,
        defaultWorkingDays: Math.max(1, Math.min(31, Number(defaultWorkingDays) || 22)),
        pph21Enabled,
        bpjsEnabled,
        overtimeMultiplier: Math.max(1, Math.min(5, Number(overtimeMultiplier) || 1.5)),
        lateDeductionPerMinute: Math.max(0, Math.round(Number(lateDeductionPerMinute) || 0)),
        bpjsKesRate: Math.max(0, Math.min(0.25, Number(bpjsKesPercent) / 100)),
        bpjsTkRate: Math.max(0, Math.min(0.25, Number(bpjsTkPercent) / 100)),
        applyPayrollModeToAllEmployees: applyToAll,
      });
      setSavedMsg('Konfigurasi sistem penggajian berhasil disimpan.');
      onSaved(res.settings, applyToAll);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan konfigurasi sistem penggajian.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {!compactHeader && (
        <div>
          <h2 className="text-xl font-bold text-slate-100">
            Konfigurasi Sistem Penggajian
          </h2>
          <p className="text-sm text-slate-400">
            Atur skema gaji bulanan/harian, aktif-nonaktif pajak PPh 21, BPJS, denda keterlambatan, dan pengali lembur
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="pay-mode" className="block text-sm text-slate-200">
            Skema Penggajian Default
          </label>
          <select
            id="pay-mode"
            value={payrollMode}
            onChange={(e) => setPayrollMode(e.target.value as SalaryType)}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100"
          >
            <option value="monthly">Bulanan (Gaji Pokok Tetap)</option>
            <option value="daily">Harian (Gaji/Hari × Hari Hadir)</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pay-workdays" className="block text-sm text-slate-200">
            Hari Kerja Default per Bulan
          </label>
          <input
            id="pay-workdays"
            type="number"
            min={1}
            max={31}
            required
            value={defaultWorkingDays}
            onChange={(e) => setDefaultWorkingDays(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
          />
        </div>
      </div>

      <label className="flex items-start gap-3 bg-[#0D1219] border border-slate-800 rounded-lg p-3.5 cursor-pointer">
        <input
          type="checkbox"
          checked={applyToAll}
          onChange={(e) => setApplyToAll(e.target.checked)}
          className="mt-0.5 w-4 h-4 accent-[#14B8A6]"
        />
        <span className="text-xs sm:text-sm text-slate-300">
          Terapkan skema penggajian ini ({payrollMode === 'daily' ? 'Harian' : 'Bulanan'}) ke seluruh karyawan aktif saat menyimpan
        </span>
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-[#0D1219] border border-slate-800 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="toggle-pph21" className="text-sm font-medium text-slate-100 cursor-pointer">
              Potongan Pajak PPh 21
            </label>
            <input
              id="toggle-pph21"
              type="checkbox"
              checked={pph21Enabled}
              onChange={(e) => setPph21Enabled(e.target.checked)}
              className="w-4 h-4 accent-[#14B8A6]"
            />
          </div>
          <p className="text-xs text-slate-400">
            {pph21Enabled
              ? 'Aktif: PPh 21 dihitung otomatis saat membuat draft slip gaji.'
              : 'Nonaktif: Seluruh slip gaji baru tidak dikenakan potongan PPh 21 (Rp 0).'}
          </p>
        </div>

        <div className="bg-[#0D1219] border border-slate-800 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="toggle-bpjs" className="text-sm font-medium text-slate-100 cursor-pointer">
              Potongan BPJS Kes &amp; TK
            </label>
            <input
              id="toggle-bpjs"
              type="checkbox"
              checked={bpjsEnabled}
              onChange={(e) => setBpjsEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#14B8A6]"
            />
          </div>
          <p className="text-xs text-slate-400">
            {bpjsEnabled
              ? `Aktif: BPJS Kesehatan ${bpjsKesPercent}% + TK ${bpjsTkPercent}% dari gaji pokok.`
              : 'Nonaktif: Tidak ada potongan BPJS pada perhitungan slip gaji.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="pay-bpjs-kes" className="block text-sm text-slate-200">
            Tarif BPJS Kesehatan (%)
          </label>
          <input
            id="pay-bpjs-kes"
            type="number"
            step="0.1"
            min={0}
            max={25}
            disabled={!bpjsEnabled}
            value={bpjsKesPercent}
            onChange={(e) => setBpjsKesPercent(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono disabled:opacity-50"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pay-bpjs-tk" className="block text-sm text-slate-200">
            Tarif BPJS Ketenagakerjaan (%)
          </label>
          <input
            id="pay-bpjs-tk"
            type="number"
            step="0.1"
            min={0}
            max={25}
            disabled={!bpjsEnabled}
            value={bpjsTkPercent}
            onChange={(e) => setBpjsTkPercent(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono disabled:opacity-50"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pay-late-rate" className="block text-sm text-slate-200">
            Potongan Terlambat (Rp / Menit)
          </label>
          <input
            id="pay-late-rate"
            type="number"
            min={0}
            step={100}
            required
            value={lateDeductionPerMinute}
            onChange={(e) => setLateDeductionPerMinute(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pay-ot-mult" className="block text-sm text-slate-200">
            Pengali Upah Lembur (× Tarif/Jam)
          </label>
          <input
            id="pay-ot-mult"
            type="number"
            min={1}
            max={5}
            step="0.1"
            required
            value={overtimeMultiplier}
            onChange={(e) => setOvertimeMultiplier(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm text-slate-100 font-mono"
          />
        </div>
      </div>

      {error && (
        <p className="text-sm text-rose-400" role="alert">
          {error}
        </p>
      )}
      {savedMsg && (
        <p className="text-sm text-emerald-400" role="status">
          {savedMsg}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
          >
            Tutup
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] text-sm font-semibold hover:bg-[#2DD4BF] disabled:opacity-50"
        >
          {saving ? 'Menyimpan...' : 'Simpan Sistem Penggajian'}
        </button>
      </div>
    </form>
  );
}
