import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { acceptPrivacyConsent } from '../lib/api';

interface ConsentModalProps {
  open: boolean;
  onAccepted: (acceptedAt: string) => void;
}

export function ConsentModal({ open, onAccepted }: ConsentModalProps) {
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleConfirm() {
    if (!checked) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await acceptPrivacyConsent();
      onAccepted(res.consentAcceptedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan persetujuan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-title"
    >
      <div className="max-w-lg w-full bg-[#141B24] border border-slate-700/80 rounded-xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-[#14B8A6]/15 text-[#2DD4BF] shrink-0">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="consent-title" className="text-lg font-semibold text-slate-100">
              Persetujuan Data Foto &amp; Lokasi GPS
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Sesuai prinsip perlindungan data pribadi, mohon baca dan setujui ketentuan berikut sebelum melakukan absensi.
            </p>
          </div>
        </div>

        <div className="bg-[#0D1219] border border-slate-800 rounded-lg p-4 space-y-2.5 text-sm text-slate-300 leading-relaxed">
          <p>
            1. <strong className="text-slate-100">Foto Kamera Langsung:</strong> Foto wajah (selfie) atau foto lokasi kerja hanya diambil saat Anda menekan tombol kamera dan disimpan terenkripsi untuk verifikasi kehadiran oleh Admin/HRD.
          </p>
          <p>
            2. <strong className="text-slate-100">Koordinat GPS &amp; Perangkat:</strong> Koordinat lokasi direkam sesaat ketika absen masuk/pulang untuk validasi radius kantor (geofencing), bukan pelacakan berkelanjutan di luar jam absensi.
          </p>
          <p>
            3. <strong className="text-slate-100">Akses Terbatas:</strong> Foto dan slip gaji hanya dapat diakses oleh Anda dan Admin/HRD yang berwenang melalui tautan bertanda tangan berbatas waktu.
          </p>
        </div>

        <label className="flex items-start gap-3 text-sm text-slate-200 select-none min-h-[44px]">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-1 w-4 h-4 rounded border-slate-600 bg-[#0D1219] text-[#14B8A6]"
          />
          <span>
            Saya memahami dan menyetujui penggunaan foto kamera, koordinat GPS, dan metadata perangkat untuk pencatatan absensi dan penggajian.
          </span>
        </label>

        {error && (
          <p className="text-sm text-rose-400" role="alert">
            {error}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!checked || submitting}
            onClick={handleConfirm}
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] disabled:opacity-40 transition-colors"
          >
            {submitting ? 'Menyimpan...' : 'Setujui & Lanjutkan'}
          </button>
        </div>
      </div>
    </div>
  );
}
