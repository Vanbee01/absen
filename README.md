# HRIS Workspace — Absensi & Penggajian Multi-Perusahaan

Aplikasi web full-stack untuk perusahaan di Indonesia: absensi berbasis foto kamera dan geofencing GPS, jadwal shift, izin/cuti, data karyawan, serta penggajian. Setiap perusahaan memiliki kode workspace dan database SQLite terisolasi.

## Arsitektur & Catatan Implementasi
- **Pedoman Desain (`anti-slop`)**: Mengikuti prinsip kurasi antarmuka dari `https://github.com/miqdadbadjuber/anti-slop` (sebagai rulebook desain & kualitas kode, tanpa komponen generik, tema gelap slate `#0D1219` / `#141B24` dengan satu aksen `#14B8A6`, tipografi `Plus Jakarta Sans` + `DM Sans` + `JetBrains Mono` `tabular-nums`, kontrol aksesibel WCAG AA).
- **Backend REST API**: Express.js (`server.ts`) dengan validasi input Zod, pembatasan laju login (*rate limiting*), hashing kata sandi `bcryptjs`, autentikasi JWT HMAC-SHA256 (disimpan hanya di memori klien), verifikasi token Google/Firebase Auth, dan penyimpanan berkas privat (foto absensi & lampiran izin) yang hanya dapat diakses melalui tautan bertanda tangan (*signed URL*) berbatas waktu.
- **Database multi-perusahaan**: Registry perusahaan berada di `.data/nusakerja.db`; setiap perusahaan selain Tangcity Mall memiliki file database terpisah di `.data/companies/company-<id>.db`. Request terautentikasi diarahkan ke database workspace melalui `AsyncLocalStorage`, sehingga query lama yang memakai `getDb()` tetap terisolasi per perusahaan.
- **Penyimpanan privat**: Upload Tangcity Mall tetap memakai `.data/uploads`; upload workspace lain berada di `.data/companies/<id>/uploads`. Tautan foto/lampiran ditandatangani dengan ID perusahaan.
- **Migrasi legacy**: Data dan ID Tangcity Mall dipertahankan sebagai workspace pertama. Migrasi membuat tabel registry dan membership serta tidak menghapus data absensi, cuti, slip gaji, shift, atau pegawai.
- **Dokumen & Ekspor**: Pembuatan slip gaji dan laporan absensi PDF langsung di server menggunakan `pdfkit`, serta ekspor CSV dan Excel (`.xls`).

## Struktur Proyek
```text
├── db/
│   └── schema.sql                 # DDL skema relasional & ringkasan ERD
├── src/
│   ├── components/
│   │   ├── AdminWorkspace.tsx     # Dashboard, Karyawan CRUD, Monitoring, Cuti, Penggajian, Pengaturan
│   │   ├── CameraAttendanceCard.tsx # Kamera getUserMedia, kompresi JPEG, GPS & Geofencing
│   │   ├── ConsentModal.tsx       # Persetujuan data foto & GPS
│   │   ├── EmployeeWorkspace.tsx  # Portal mobile-first Karyawan
│   │   ├── ErrorBoundary.tsx
│   │   ├── LoginView.tsx
│   │   ├── PayslipModal.tsx       # Pratinjau rincian & unduh PDF slip gaji
│   │   └── StatusLabel.tsx
│   ├── lib/
│   │   ├── api.ts                 # Klien REST API dengan Bearer token di memori
│   │   └── firebase.ts            # Konfigurasi Firebase Auth & Firestore
│   ├── server/
│   │   ├── auth.ts                # Bcrypt, JWT, signed asset URL, rate limit
│   │   ├── database.ts            # Registry dan database SQLite per workspace
│   │   ├── tenant-context.ts      # Konteks perusahaan per request
│   │   ├── tenancy-migration.ts   # Migrasi workspace legacy dan membership
│   │   ├── pdf.ts                 # Generator PDF Slip Gaji & Laporan CSV/Excel/PDF
│   │   └── storage.ts             # Validasi magic-bytes & penyimpanan foto privat
│   ├── shared/
│   │   ├── payroll.ts             # Kalkulasi Haversine geofence, terlambat, lembur, PPh21, BPJS
│   │   ├── payroll.test.ts        # Unit test logika absensi & penggajian
│   │   └── types.ts
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── server.ts                      # Entry point Express + Vite middleware
├── firebase-blueprint.json
├── firestore.rules
└── .env.example
```

## Workspace dan Login
- **Tangcity Mall** tetap menjadi workspace pertama. Kode workspace: `tangcity-mall`.
- Perusahaan baru mendaftar dari tab **Daftarkan Perusahaan** pada halaman masuk. Pendaftaran membuat database terpisah dan akun Owner pertama.
- Owner/HRD masuk menggunakan kode workspace, email/NIK, dan kata sandi.
- Kode workspace perusahaan baru ditampilkan di sidebar dashboard HR.
- Setiap database perusahaan disimpan sebagai file terpisah; seluruh folder `.data` harus berada di persistent volume Railway dan masuk dalam prosedur backup.

## Super Admin Platform
- Dashboard pengelola seluruh workspace tersedia pada route `/super-admin`.
- Login Super Admin terpisah dari login HRD/Owner. Backend hanya menerima kredensial yang dikonfigurasi melalui environment `SUPER_ADMIN_EMAIL` dan `SUPER_ADMIN_PASSWORD`.
- Kata sandi minimal 12 karakter. Simpan kredensial sebagai Railway service variables; jangan pernah memasukkannya ke repository.
- Dashboard menampilkan ringkasan jumlah perusahaan/karyawan, pencarian workspace, serta aksi mengaktifkan dan menonaktifkan perusahaan. Penghapusan workspace tidak disediakan agar data perusahaan tidak terhapus secara tidak sengaja.
- Token Super Admin berlaku 4 jam dan disimpan di memori browser saja. Endpoint pengelolaan perusahaan dilindungi middleware khusus Super Admin.

## Batasan Operasional untuk Skala SaaS
Implementasi awal memakai satu file SQLite per perusahaan pada persistent volume Railway. Ini memberi isolasi data yang jelas untuk tahap awal, tetapi aplikasi harus tetap berjalan dengan satu replica dan satu region selama masih memakai volume SQLite lokal. Jangan menambah replica/region atau menghapus volume. Untuk skala besar dan high availability, tahap berikutnya adalah migrasi ke PostgreSQL terkelola dengan tenant isolation di database serta object storage untuk foto/lampiran.

## Akun Demo Pengembangan (Legacy Seed)
Akun di bawah hanya dibuat pada database pengembangan non-production yang masih kosong. Akun demo tidak dibuat otomatis pada instalasi produksi.
- **Admin / HRD**: `admin@nusakerja.id` (NIK: `ADM-001`) · Kata sandi: `AdminNusa2026!`
- **Karyawan (Mode Lokasi)**: `budi.santoso@nusakerja.id` (NIK: `EMP-101`) · Kata sandi: `Karyawan2026!`
- **Karyawan (Mode Selfie)**: `siti.rahma@nusakerja.id` (NIK: `EMP-102`) · Kata sandi: `Karyawan2026!`

## Menjalankan Secara Lokal
1. Salin `.env.example` menjadi `.env`. Atur `JWT_SECRET` yang kuat dan stabil; jangan mengandalkan secret acak untuk produksi.
2. Pasang dependensi: `npm install`
3. Jalankan unit test: `npm test` (mencakup migrasi dan isolasi database tenant)
4. Jalankan server pengembangan: `npm run dev` (berjalan di `http://localhost:3000`)
5. Build produksi: `npm run build` lalu `npm start`
