import { KeyRound, LogIn } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  loginWithCredentials,
  loginWithFirebaseToken,
  type AuthSessionResponse,
} from '../lib/api';
import { signInWithGooglePopup } from '../lib/firebase';

interface LoginViewProps {
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await loginWithCredentials(identifier, password);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickLogin(demoEmail: string, demoPassword: string) {
    setIdentifier(demoEmail);
    setPassword(demoPassword);
    setError(null);
    setLoading(true);
    try {
      const session = await loginWithCredentials(demoEmail, demoPassword);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke akun demo.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setGoogleLoading(true);
    try {
      const idToken = await signInWithGooglePopup();
      const session = await loginWithFirebaseToken(idToken);
      onAuthenticated(session);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Masuk dengan Google dibatalkan atau gagal diverifikasi.',
      );
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0D1219] text-[#F1F5F9] flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Kolom Pengenalan Produk */}
        <section className="lg:col-span-6 bg-[#141B24] border border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#14B8A6] text-[#042F2E] font-display font-bold text-lg flex items-center justify-center">
                NK
              </div>
              <span className="font-display font-bold text-xl tracking-tight text-slate-100">
                NusaKerja
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-slate-100 leading-tight">
              Manajemen Absensi Kamera &amp; Penggajian Karyawan
            </h1>
            <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
              Pencatatan kehadiran berbasis kamera langsung dan geofencing kantor, persetujuan izin/cuti terpusat, serta pembuatan dan distribusi slip gaji PDF.
            </p>
          </div>

          <div className="border-t border-slate-800 pt-5 space-y-3">
            <p className="text-xs font-medium text-slate-400">
              Akses Akun Demo Cepat
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleQuickLogin('admin@nusakerja.id', 'AdminNusa2026!')}
                className="min-h-[48px] text-left p-3 rounded-lg bg-[#0D1219] border border-slate-700/80 hover:border-[#14B8A6] transition-colors"
              >
                <div className="text-sm font-semibold text-slate-100">Admin / HRD</div>
                <div className="text-xs font-mono text-slate-400 mt-0.5 truncate">
                  admin@nusakerja.id
                </div>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleQuickLogin('budi.santoso@nusakerja.id', 'Karyawan2026!')}
                className="min-h-[48px] text-left p-3 rounded-lg bg-[#0D1219] border border-slate-700/80 hover:border-[#14B8A6] transition-colors"
              >
                <div className="text-sm font-semibold text-slate-100">Karyawan (EMP-101)</div>
                <div className="text-xs font-mono text-slate-400 mt-0.5 truncate">
                  budi.santoso@nusakerja.id
                </div>
              </button>
            </div>
          </div>
        </section>

        {/* Kolom Form Login */}
        <section className="lg:col-span-6 bg-[#141B24] border border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-center space-y-6">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">Masuk ke Akun Anda</h2>
            <p className="text-sm text-slate-400 mt-1">
              Gunakan Email perusahaan atau NIK beserta kata sandi Anda.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-identifier" className="block text-sm font-medium text-slate-200">
                Email atau NIK Karyawan
              </label>
              <input
                id="login-identifier"
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="contoh: budi.santoso@nusakerja.id atau EMP-101"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0D1219] border border-slate-700 text-slate-100 placeholder:text-slate-500 text-sm focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-200">
                Kata Sandi
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0D1219] border border-slate-700 text-slate-100 placeholder:text-slate-500 text-sm focus:border-[#14B8A6] focus:outline-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/60 text-sm text-rose-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>{loading ? 'Memverifikasi...' : 'Masuk'}</span>
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-800" />
            <span className="shrink mx-3 text-xs text-slate-500">atau</span>
            <div className="flex-grow border-t border-slate-800" />
          </div>

          <button
            type="button"
            disabled={loading || googleLoading}
            onClick={handleGoogleLogin}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-700 bg-[#0D1219] text-slate-200 font-medium text-sm hover:bg-slate-800/80 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
          >
            <KeyRound className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
            <span>{googleLoading ? 'Menghubungkan Google...' : 'Masuk dengan Akun Google'}</span>
          </button>
        </section>
      </div>
    </main>
  );
}
