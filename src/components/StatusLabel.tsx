import { AlertTriangle, CheckCircle2, Clock, FileCheck, XCircle } from 'lucide-react';

type StatusValue =
  | 'Hadir'
  | 'Terlambat'
  | 'Izin'
  | 'Sakit'
  | 'Cuti'
  | 'Alpha'
  | 'Menunggu'
  | 'Disetujui'
  | 'Ditolak'
  | 'Draft'
  | 'Terbit';

const STATUS_STYLES: Record<
  StatusValue,
  { color: string; icon: 'check' | 'clock' | 'info' | 'x' | 'draft' }
> = {
  Hadir: { color: 'text-emerald-400', icon: 'check' },
  Disetujui: { color: 'text-emerald-400', icon: 'check' },
  Terbit: { color: 'text-emerald-400', icon: 'check' },
  Terlambat: { color: 'text-amber-400', icon: 'clock' },
  Menunggu: { color: 'text-amber-400', icon: 'clock' },
  Draft: { color: 'text-amber-400', icon: 'draft' },
  Izin: { color: 'text-sky-400', icon: 'info' },
  Sakit: { color: 'text-sky-400', icon: 'info' },
  Cuti: { color: 'text-sky-400', icon: 'info' },
  Alpha: { color: 'text-rose-400', icon: 'x' },
  Ditolak: { color: 'text-rose-400', icon: 'x' },
};

export function StatusLabel({ value }: { value: StatusValue }) {
  const cfg = STATUS_STYLES[value] ?? { color: 'text-slate-300', icon: 'info' };
  const Icon =
    cfg.icon === 'check'
      ? CheckCircle2
      : cfg.icon === 'clock'
        ? Clock
        : cfg.icon === 'x'
          ? XCircle
          : cfg.icon === 'draft'
            ? FileCheck
            : AlertTriangle;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{value}</span>
    </span>
  );
}
