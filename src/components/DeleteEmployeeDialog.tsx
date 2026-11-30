import { AlertTriangle, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  deleteEmployeePermanently,
  fetchEmployeeDeletionImpact,
  type EmployeeDeletionImpact,
} from '../lib/api';
import type { EmployeeProfile } from '../shared/types';

interface DeleteEmployeeDialogProps {
  employee: EmployeeProfile;
  onClose: () => void;
  onDeleted: (message: string) => void;
}

export function DeleteEmployeeDialog({
  employee,
  onClose,
  onDeleted,
}: DeleteEmployeeDialogProps) {
  const [impact, setImpact] = useState<EmployeeDeletionImpact | null>(null);
  const [loading, setLoading] = useState(true);
  const [acknowledged, setAcknowledged] = useState(false);
  const [nikInput, setNikInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchEmployeeDeletionImpact(employee.id)
      .then((res) => {
        if (!cancelled) setImpact(res.impact);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Gagal memuat dampak penghapusan.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [employee.id]);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, submitting]);

  const nikMatches =
    nikInput.trim().toUpperCase() === employee.nik.trim().toUpperCase();
  const canDelete = !!impact && acknowledged && nikMatches && !submitting;

  const handleDelete = async () => {
    if (!canDelete) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await deleteEmployeePermanently(employee.id, nikInput.trim());
      const r = res.result;
      onDeleted(
        `${employee.fullName} (${employee.nik}) berhasil dihapus beserta ${r.attendanceCount} absensi, ${r.leaveCount} izin/cuti, ${r.payslipCount} slip gaji, dan ${r.notificationCount} notifikasi.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} Tidak ada data yang dihapus.`
          : 'Gagal menghapus karyawan. Tidak ada data yang dihapus.',
      );
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-emp-title"
      aria-describedby="delete-emp-desc"
    >
      <div className="max-w-lg w-full bg-[#141B24] border border-rose-900/70 rounded-xl p-6 space-y-4 my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 shrink-0 rounded-full bg-rose-950 border border-rose-800 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-rose-400" aria-hidden="true" />
            </div>
            <div>
              <h2 id="delete-emp-title" className="text-lg font-semibold text-slate-100">
                Hapus Karyawan
              </h2>
              <p id="delete-emp-desc" className="text-sm text-slate-300">
                <span className="font-semibold">{employee.fullName}</span> ({employee.nik}) akan
                dihapus <span className="font-semibold text-rose-300">permanen</span>. Tindakan
                ini tidak dapat dibatalkan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup"
            className="min-h-[36px] min-w-[36px] rounded-md text-slate-400 hover:bg-slate-800 flex items-center justify-center disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-400" role="status">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            Menghitung data yang terdampak...
          </div>
        )}

        {impact && (
          <>
            <div className="rounded-lg bg-[#0D1219] border border-slate-800 p-4 space-y-2 text-sm">
              <p className="text-slate-400 text-xs font-medium">
                Data berikut akan ikut terhapus:
              </p>
              <ul className="space-y-1.5 text-slate-200">
                <li>
                  Akun login &amp; profil karyawan ({impact.employee.email})
                </li>
                <li>
                  <span className="font-mono tabular-nums font-semibold">
                    {impact.attendanceCount}
                  </span>{' '}
                  catatan absensi
                  {impact.fileCount > 0 && ` (termasuk ${impact.fileCount} berkas foto/lampiran)`}
                </li>
                <li>
                  <span className="font-mono tabular-nums font-semibold">{impact.leaveCount}</span>{' '}
                  pengajuan izin/cuti
                </li>
                <li>
                  <span className="font-mono tabular-nums font-semibold">
                    {impact.payslipCount}
                  </span>{' '}
                  slip gaji ({impact.publishedPayslipCount} terbit, {impact.draftPayslipCount}{' '}
                  draf)
                </li>
                <li>
                  <span className="font-mono tabular-nums font-semibold">
                    {impact.notificationCount}
                  </span>{' '}
                  notifikasi
                </li>
              </ul>
              <p className="text-slate-400 text-xs font-medium pt-2">Yang dipertahankan:</p>
              <ul className="space-y-1.5 text-slate-300 text-xs list-disc pl-4">
                <li>
                  Satu catatan audit berisi NIK, nama, email, waktu, admin yang menghapus, dan
                  jumlah data yang dihapus.
                </li>
                <li>
                  Email ini tidak bisa dibuat ulang otomatis lewat Google Sign-In. Untuk
                  mempekerjakan kembali, daftarkan lewat Tambah Karyawan.
                </li>
                {impact.reviewedLeaveCount > 0 && (
                  <li>
                    {impact.reviewedLeaveCount} pengajuan izin/cuti karyawan lain yang pernah
                    ditinjau akun ini tetap ada; kolom peninjau dikosongkan.
                  </li>
                )}
                <li>Data karyawan lain dan pengaturan perusahaan tidak berubah.</li>
              </ul>
            </div>

            {impact.publishedPayslipCount > 0 && (
              <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-900/60 rounded-lg p-3">
                Karyawan ini memiliki {impact.publishedPayslipCount} slip gaji yang sudah terbit.
                Unduh dan arsipkan dahulu bila diperlukan untuk pembukuan atau kewajiban
                ketenagakerjaan. Bila hanya ingin mencabut akses, gunakan tombol Nonaktifkan.
              </p>
            )}

            <label className="flex items-start gap-2.5 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                disabled={submitting}
                className="mt-0.5 w-4 h-4 accent-rose-500"
              />
              <span>
                Saya mengerti bahwa seluruh data di atas akan terhapus permanen dan tidak dapat
                dipulihkan.
              </span>
            </label>

            <div className="space-y-1.5">
              <label htmlFor="delete-emp-nik" className="text-sm text-slate-300">
                Ketik NIK{' '}
                <span className="font-mono font-semibold text-slate-100">{employee.nik}</span>{' '}
                untuk melanjutkan
              </label>
              <input
                id="delete-emp-nik"
                type="text"
                value={nikInput}
                onChange={(e) => setNikInput(e.target.value)}
                disabled={submitting}
                autoComplete="off"
                spellCheck={false}
                placeholder={employee.nik}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-[#0D1219] border border-slate-700 text-sm font-mono text-slate-100 placeholder:text-slate-600"
              />
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="text-sm text-rose-300 bg-rose-950/50 border border-rose-900 rounded-lg p-3">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            ref={cancelRef}
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-700 text-slate-200 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={!canDelete}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {submitting ? 'Menghapus...' : 'Hapus Karyawan Permanen'}
          </button>
        </div>
      </div>
    </div>
  );
}
