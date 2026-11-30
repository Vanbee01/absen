import { Download, X } from 'lucide-react';
import { useState } from 'react';
import { downloadAuthenticatedBlob } from '../lib/api';
import { formatRupiah } from '../shared/payroll';
import type { PayslipRecord } from '../shared/types';
import { StatusLabel } from './StatusLabel';

interface PayslipModalProps {
  payslip: PayslipRecord | null;
  onClose: () => void;
}

export function PayslipModal({ payslip, onClose }: PayslipModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!payslip) return null;

  async function handleDownloadPdf() {
    if (!payslip) return;
    setDownloading(true);
    setError(null);
    try {
      await downloadAuthenticatedBlob(
        `/api/payslips/${payslip.id}/pdf`,
        `slip-gaji-${payslip.slipNumber}.pdf`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh PDF.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payslip-modal-title"
    >
      <div className="max-w-2xl w-full max-h-[90vh] overflow-y-auto bg-[#141B24] border border-slate-700/80 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="text-xs font-mono text-slate-400">{payslip.slipNumber}</p>
            <h2 id="payslip-modal-title" className="text-lg font-semibold text-slate-100 mt-0.5">
              Slip Gaji Periode {payslip.period}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
              <span>{payslip.employeeName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{payslip.employeeNik}</span>
              <span aria-hidden="true">·</span>
              <span>{payslip.division}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <StatusLabel value={payslip.status} />
            <button
              type="button"
              aria-label="Tutup rincian slip gaji"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 flex items-center justify-center"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs bg-[#0D1219] border border-slate-800 rounded-lg p-3.5">
          <div>
            <span className="text-slate-400 block">Skema &amp; Harian</span>
            <span className="font-mono font-semibold text-slate-100 tabular-nums">
              {payslip.salaryType === 'daily' ? 'Harian' : 'Bulanan'} · {formatRupiah(payslip.dailySalary)}/hr
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Hari Hadir</span>
            <span className="font-mono font-semibold text-slate-100 tabular-nums">
              {payslip.presentDays} / {payslip.workingDays} hr
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Terlambat</span>
            <span className="font-mono font-semibold text-slate-100 tabular-nums">
              {payslip.lateMinutes} menit
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Alpha</span>
            <span className="font-mono font-semibold text-slate-100 tabular-nums">
              {payslip.alphaDays} hari
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Lembur</span>
            <span className="font-mono font-semibold text-slate-100 tabular-nums">
              {payslip.overtimeHours} jam
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-emerald-400">Rincian Pendapatan</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">Gaji Pokok</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.baseSalary)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Tunjangan Transport</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.allowanceTransport)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Tunjangan Makan</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.allowanceMeal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Tunjangan Jabatan</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.allowancePosition)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Upah Lembur</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.overtimePay)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Bonus</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.bonus)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-2 font-semibold">
                <span className="text-slate-200">Total Pendapatan</span>
                <span className="font-mono tabular-nums text-emerald-400">{formatRupiah(payslip.totalEarnings)}</span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-rose-400">Rincian Potongan</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">Keterlambatan</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.deductionLate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Alpha</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.deductionAlpha)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">BPJS Kesehatan</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.deductionBpjsKes)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">BPJS Ketenagakerjaan</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.deductionBpjsTk)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">
                  {payslip.pph21Applied ? 'Pajak PPh 21' : 'Pajak PPh 21 (Nonaktif)'}
                </span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.deductionPph21)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Kasbon / Pinjaman</span>
                <span className="font-mono tabular-nums text-slate-100">{formatRupiah(payslip.deductionKasbon)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-2 font-semibold">
                <span className="text-slate-200">Total Potongan</span>
                <span className="font-mono tabular-nums text-rose-400">{formatRupiah(payslip.totalDeductions)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-[#0D1219] border border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs text-slate-400 block">Gaji Bersih Diterima</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-[#2DD4BF]">
              {formatRupiah(payslip.netSalary)}
            </span>
          </div>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPdf}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>{downloading ? 'Mengunduh PDF...' : 'Unduh Slip Gaji (PDF)'}</span>
          </button>
        </div>

        {payslip.notes && (
          <p className="text-xs text-slate-400">Catatan: {payslip.notes}</p>
        )}
        {error && (
          <p className="text-sm text-rose-400" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
