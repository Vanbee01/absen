import {
  Activity, Building2, CheckCircle2, Clock3, LogOut, RefreshCw,
  Search, ShieldCheck, Users, XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  fetchSuperAdminOverview,
  loginSuperAdmin,
  setAuthToken,
  setSuperAdminCompanyStatus,
  type SuperAdminOverview,
} from '../lib/api';

const fieldClass = 'w-full min-h-[46px] rounded-lg border border-slate-700 bg-[#0D1219] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-400 focus:outline-none';

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function statusLabel(status: SuperAdminOverview['companies'][number]['status']): string {
  if (status === 'active') return 'Aktif';
  if (status === 'suspended') return 'Dinonaktifkan';
  return 'Menunggu';
}

export function SuperAdminWorkspace() {
  const [authenticated, setAuthenticated] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [overview, setOverview] = useState<SuperAdminOverview | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyCompanyId, setBusyCompanyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOverview(await fetchSuperAdminOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data platform.');
      if (err instanceof Error && /Sesi|Token|akses/i.test(err.message)) {
        setAuthToken(null);
        setAuthenticated(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authenticated) void loadOverview();
  }, [authenticated, loadOverview]);

  const filteredCompanies = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (overview?.companies ?? []).filter((company) =>
      !query || [company.name, company.slug, String(company.id)].some((value) => value.toLowerCase().includes(query)),
    );
  }, [overview, search]);

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await loginSuperAdmin(email.trim(), password);
      setPassword('');
      setAuthenticated(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login Super Admin gagal.');
    } finally {
      setLoading(false);
    }
  }

  async function handleStatusChange(companyId: number, companyName: string, nextStatus: 'active' | 'suspended') {
    const action = nextStatus === 'active' ? 'mengaktifkan' : 'menonaktifkan';
    if (!window.confirm(`Yakin ingin ${action} workspace “${companyName}”?`)) return;
    setBusyCompanyId(companyId);
    setError(null);
    setNotice(null);
    try {
      await setSuperAdminCompanyStatus(companyId, nextStatus);
      setNotice(`Workspace ${companyName} berhasil ${nextStatus === 'active' ? 'diaktifkan' : 'dinonaktifkan'}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status perusahaan gagal diperbarui.');
    } finally {
      setBusyCompanyId(null);
    }
  }

  function handleLogout() {
    setAuthToken(null);
    setAuthenticated(false);
    setOverview(null);
    setEmail('');
    setPassword('');
    setNotice(null);
    setError(null);
  }

  if (!authenticated) {
    return (
      <main className="min-h-screen bg-[#0D1219] px-4 py-10 text-slate-100 flex items-center justify-center">
        <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#141B24] p-7 shadow-2xl">
          <div className="mb-7 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-400/10 text-teal-300">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal-300">Platform Control</p>
              <h1 className="text-xl font-bold">Super Admin</h1>
            </div>
          </div>
          <p className="mb-6 text-sm leading-relaxed text-slate-400">
            Masuk untuk mengelola seluruh perusahaan yang terdaftar di platform.
            Akun ini terpisah dari akun HRD dan Owner perusahaan.
          </p>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="super-admin-email" className="mb-1.5 block text-sm font-medium text-slate-200">Email Super Admin</label>
              <input id="super-admin-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} className={fieldClass} placeholder="admin@domain.com" />
            </div>
            <div>
              <label htmlFor="super-admin-password" className="mb-1.5 block text-sm font-medium text-slate-200">Kata sandi</label>
              <input id="super-admin-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className={fieldClass} placeholder="Kata sandi Super Admin" />
            </div>
            {error && <div role="alert" className="rounded-lg border border-rose-800 bg-rose-950/40 p-3 text-sm text-rose-300">{error}</div>}
            <button type="submit" disabled={loading} className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-teal-400 px-4 font-semibold text-[#042F2E] transition hover:bg-teal-300 disabled:opacity-50">
              <ShieldCheck className="h-4 w-4" />
              {loading ? 'Memverifikasi...' : 'Masuk ke Super Admin'}
            </button>
          </form>
          <a href="/" className="mt-6 block text-center text-sm text-slate-500 hover:text-teal-300">Kembali ke halaman absensi</a>
        </section>
      </main>
    );
  }

  const stats = overview?.stats;
  const statCards = [
    { label: 'Total perusahaan', value: stats?.totalCompanies ?? 0, icon: Building2 },
    { label: 'Perusahaan aktif', value: stats?.activeCompanies ?? 0, icon: CheckCircle2 },
    { label: 'Dinonaktifkan', value: stats?.suspendedCompanies ?? 0, icon: XCircle },
    { label: 'Total karyawan', value: stats?.totalEmployees ?? 0, icon: Users },
  ];

  return (
    <main className="min-h-screen bg-[#0D1219] text-slate-100">
      <header className="border-b border-slate-800 bg-[#111923]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-400/10 text-teal-300"><ShieldCheck className="h-5 w-5" /></div>
            <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-300">Platform Control</p><h1 className="text-lg font-bold">Super Admin</h1></div>
          </div>
          <button type="button" onClick={handleLogout} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:bg-slate-800"><LogOut className="h-4 w-4" />Keluar</button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-7 px-4 py-7 sm:px-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div><p className="text-sm text-teal-300">Ringkasan platform</p><h2 className="mt-1 text-2xl font-bold">Kelola seluruh perusahaan</h2><p className="mt-1 text-sm text-slate-400">Pantau workspace dan status akun perusahaan dari satu tempat.</p></div>
          <button type="button" onClick={() => void loadOverview()} disabled={loading} className="inline-flex min-h-[40px] items-center justify-center gap-2 self-start rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Perbarui data</button>
        </div>

        {error && <div role="alert" className="rounded-lg border border-rose-800 bg-rose-950/40 p-3 text-sm text-rose-300">{error}</div>}
        {notice && <div role="status" className="rounded-lg border border-teal-800 bg-teal-950/30 p-3 text-sm text-teal-200">{notice}</div>}

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {statCards.map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-xl border border-slate-800 bg-[#141B24] p-5">
              <div className="flex items-center justify-between"><span className="text-sm text-slate-400">{label}</span><Icon className="h-5 w-5 text-teal-300" /></div>
              <p className="mt-3 font-mono text-3xl font-semibold tabular-nums">{value.toLocaleString('id-ID')}</p>
            </div>
          ))}
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-800 bg-[#141B24]">
          <div className="flex flex-col gap-3 border-b border-slate-800 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div><h3 className="font-semibold">Daftar perusahaan</h3><p className="mt-1 text-xs text-slate-400">{overview?.companies.length ?? 0} workspace terdaftar · {stats?.activeEmployees ?? 0} karyawan aktif</p></div>
            <div className="relative w-full sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><input aria-label="Cari perusahaan" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama, kode, atau ID..." className="min-h-[40px] w-full rounded-lg border border-slate-700 bg-[#0D1219] pl-9 pr-3 text-sm outline-none focus:border-teal-400" /></div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#101720] text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-medium">Perusahaan</th><th className="px-5 py-3 font-medium">Kode workspace</th><th className="px-5 py-3 font-medium">Karyawan</th><th className="px-5 py-3 font-medium">Terdaftar</th><th className="px-5 py-3 font-medium">Status</th><th className="px-5 py-3 text-right font-medium">Aksi</th></tr></thead>
              <tbody className="divide-y divide-slate-800">
                {filteredCompanies.map((company) => (
                  <tr key={company.id} className="hover:bg-slate-800/30">
                    <td className="px-5 py-4"><div className="font-medium text-slate-100">{company.name}</div><div className="mt-1 text-xs text-slate-500">ID #{company.id}</div></td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-300">{company.slug}</td>
                    <td className="px-5 py-4"><span className="font-mono tabular-nums">{company.activeEmployeeCount}</span><span className="text-slate-500"> / {company.employeeCount}</span></td>
                    <td className="px-5 py-4 text-slate-400">{formatDate(company.createdAt)}</td>
                    <td className="px-5 py-4"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${company.status === 'active' ? 'bg-emerald-950 text-emerald-300' : company.status === 'suspended' ? 'bg-rose-950 text-rose-300' : 'bg-amber-950 text-amber-300'}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{statusLabel(company.status)}</span></td>
                    <td className="px-5 py-4 text-right">{company.status === 'active' ? <button type="button" disabled={busyCompanyId === company.id} onClick={() => void handleStatusChange(company.id, company.name, 'suspended')} className="min-h-[34px] rounded-lg border border-rose-900 px-3 text-xs font-medium text-rose-300 hover:bg-rose-950/50 disabled:opacity-50">{busyCompanyId === company.id ? 'Memproses...' : 'Nonaktifkan'}</button> : <button type="button" disabled={busyCompanyId === company.id} onClick={() => void handleStatusChange(company.id, company.name, 'active')} className="min-h-[34px] rounded-lg border border-teal-800 px-3 text-xs font-medium text-teal-300 hover:bg-teal-950/50 disabled:opacity-50">{busyCompanyId === company.id ? 'Memproses...' : 'Aktifkan'}</button>}</td>
                  </tr>
                ))}
                {filteredCompanies.length === 0 && <tr><td colSpan={6} className="px-5 py-12 text-center text-sm text-slate-500">{loading ? 'Memuat data perusahaan...' : 'Tidak ada perusahaan yang cocok dengan pencarian.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-2 border-t border-slate-800 px-5 py-3 text-xs text-slate-500"><Activity className="h-3.5 w-3.5" />Perubahan status berlaku langsung pada akses login workspace terkait.</div>
        </section>
        <p className="flex items-center gap-2 text-xs text-slate-500"><Clock3 className="h-3.5 w-3.5" />Data dihitung dari registry dan database masing-masing workspace.</p>
      </div>
    </main>
  );
}
