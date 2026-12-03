import { KeyRound, LogIn, Building2, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  loginWithCredentials,
  loginWithFirebaseToken,
  registerCompany,
  type AuthSessionResponse,
} from '../lib/api';
import { signInWithGooglePopup } from '../lib/firebase';

interface LoginViewProps {
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [companySlug, setCompanySlug] = useState('tangcity-mall');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const companyInitials = companySlug.trim().toLowerCase() === 'tangcity-mall' ? 'TC' : 'HR';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = mode === 'login'
        ? await loginWithCredentials(identifier, password, companySlug.trim().toLowerCase())
        : await registerCompany({ companyName, ownerName, email, password });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permintaan tidak dapat diproses.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setGoogleLoading(true);
    try {
      const idToken = await signInWithGooglePopup();
      const session = await loginWithFirebaseToken(idToken, companySlug.trim().toLowerCase());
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

  const fieldClass = 'w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0D1219] border border-slate-700 text-slate-100 placeholder:text-slate-500 text-sm focus:border-[#14B8A6] focus:outline-none';

  return (
    <main className="min-h-screen bg-[#0D1219] text-[#F1F5F9] flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <section className="lg:col-span-6 bg-[#141B24] border border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#14B8A6] text-[#042F2E] font-bold text-lg flex items-center justify-center">
                {companyInitials}
              </div>
              <span className="font-bold text-xl tracking-tight text-slate-100">
                KerjaKita
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-100 leading-tight">
              Platform Absensi &amp; HR untuk Perusahaan Indonesia
            </h1>
            <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
              Kelola kehadiran, jadwal shift, izin dan cuti, data karyawan, serta penggajian dalam workspace perusahaan yang terpisah dan aman.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="rounded-lg border border-slate-800 bg-[#0D1219] p-4">
                <Building2 className="w-5 h-5 text-teal-400 mb-2" />
                <p className="text-sm font-semibold">Workspace perusahaan</p>
                <p className="text-xs text-slate-400 mt-1">Data setiap perusahaan disimpan terpisah.</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0D1219] p-4">
                <UserPlus className="w-5 h-5 text-teal-400 mb-2" />
                <p className="text-sm font-semibold">Akses tim HR</p>
                <p className="text-xs text-slate-400 mt-1">Pemilik dapat menyiapkan akun tim dan karyawan.</p>
              </div>
            </div>
          </div>
          <p className="text-xs text-slate-500">Tangcity Mall tetap menjadi workspace pertama di platform ini.</p>
        </section>

        <section className="lg:col-span-6 bg-[#141B24] border border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-center space-y-6">
          <div>
            <div className="flex gap-2 mb-5 p-1 rounded-lg bg-[#0D1219] border border-slate-800">
              <button type="button" onClick={() => { setMode('login'); setError(null); }} className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors ${mode === 'login' ? 'bg-[#14B8A6] text-[#042F2E]' : 'text-slate-400 hover:text-white'}`}>
                Masuk
              </button>
              <button type="button" onClick={() => { setMode('register'); setError(null); }} className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors ${mode === 'register' ? 'bg-[#14B8A6] text-[#042F2E]' : 'text-slate-400 hover:text-white'}`}>
                Daftarkan Perusahaan
              </button>
            </div>
            <h2 className="text-xl font-semibold text-slate-100">
              {mode === 'login' ? 'Masuk ke Workspace' : 'Buat Workspace Perusahaan'}
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              {mode === 'login'
                ? 'Masukkan kode perusahaan, email/NIK, dan kata sandi.'
                : 'Daftarkan perusahaan dan buat akun pemilik untuk mulai mengelola tim.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'login' ? (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="company-code" className="block text-sm font-medium text-slate-200">Kode perusahaan</label>
                  <input id="company-code" type="text" required autoComplete="organization" value={companySlug} onChange={(e) => setCompanySlug(e.target.value)} placeholder="contoh: tangcity-mall" className={fieldClass} />
                  <p className="text-xs text-slate-500">Gunakan kode workspace yang diberikan perusahaan.</p>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="login-identifier" className="block text-sm font-medium text-slate-200">Email atau NIK Karyawan</label>
                  <input id="login-identifier" type="text" required autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="nama@perusahaan.com atau NIK" className={fieldClass} />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="register-company" className="block text-sm font-medium text-slate-200">Nama perusahaan</label>
                  <input id="register-company" type="text" required minLength={2} maxLength={120} value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Contoh: PT Maju Bersama" className={fieldClass} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="register-owner" className="block text-sm font-medium text-slate-200">Nama pemilik / penanggung jawab</label>
                  <input id="register-owner" type="text" required minLength={2} maxLength={120} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Nama lengkap" className={fieldClass} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="register-email" className="block text-sm font-medium text-slate-200">Email pemilik</label>
                  <input id="register-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@perusahaan.com" className={fieldClass} />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-200">
                {mode === 'login' ? 'Kata sandi' : 'Buat kata sandi (minimal 8 karakter)'}
              </label>
              <input id="login-password" type="password" required minLength={mode === 'login' ? 4 : 8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Masukkan kata sandi" className={fieldClass} />
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/60 text-sm text-rose-300">
                {error}
              </div>
            )}

            <button type="submit" disabled={loading || googleLoading} className="w-full min-h-[46px] px-4 py-2.5 rounded-lg bg-[#14B8A6] text-[#042F2E] font-semibold text-sm hover:bg-[#2DD4BF] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2">
              {mode === 'login' ? <LogIn className="w-4 h-4" aria-hidden="true" /> : <Building2 className="w-4 h-4" aria-hidden="true" />}
              <span>{loading ? 'Memproses...' : mode === 'login' ? 'Masuk' : 'Daftarkan Perusahaan'}</span>
            </button>
          </form>

          {mode === 'login' && (
            <>
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-800" />
                <span className="shrink mx-3 text-xs text-slate-500">atau</span>
                <div className="flex-grow border-t border-slate-800" />
              </div>
              <button type="button" disabled={loading || googleLoading} onClick={handleGoogleLogin} className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-700 bg-[#0D1219] text-slate-200 font-medium text-sm hover:bg-slate-800/80 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2">
                <KeyRound className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
                <span>{googleLoading ? 'Menghubungkan Google...' : 'Masuk dengan Akun Google'}</span>
              </button>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
