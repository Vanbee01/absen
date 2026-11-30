# NusaKerja — Manajemen Absensi & Penggajian Karyawan

Aplikasi web full-stack untuk mengelola absensi karyawan berbasis foto kamera langsung (`getUserMedia`) dan geofencing GPS, persetujuan izin/cuti, serta perhitungan dan distribusi slip gaji PDF.

## Arsitektur & Catatan Implementasi
- **Pedoman Desain (`anti-slop`)**: Mengikuti prinsip kurasi antarmuka dari `https://github.com/miqdadbadjuber/anti-slop` (sebagai rulebook desain & kualitas kode, tanpa komponen generik, tema gelap slate `#0D1219` / `#141B24` dengan satu aksen `#14B8A6`, tipografi `Plus Jakarta Sans` + `DM Sans` + `JetBrains Mono` `tabular-nums`, kontrol aksesibel WCAG AA).
- **Backend REST API**: Express.js (`server.ts`) dengan validasi input Zod, pembatasan laju login (*rate limiting*), hashing kata sandi `bcryptjs`, autentikasi JWT HMAC-SHA256 (disimpan hanya di memori klien), verifikasi token Google/Firebase Auth, dan penyimpanan berkas privat (foto absensi & lampiran izin) yang hanya dapat diakses melalui tautan bertanda tangan (*signed URL*) berbatas waktu.
- **Database**: SQLite relasional bawaan Node.js (`node:sqlite`, skema di `db/schema.sql` kompatibel PostgreSQL/SQLite) yang diinisialisasi otomatis di `.data/nusakerja.db`, dilengkapi definisi `firebase-blueprint.json` dan `firestore.rules`.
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
│   │   ├── database.ts            # Inisialisasi SQLite & seed data awal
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

## Akun Demo (Seed Data)
- **Admin / HRD**: `admin@nusakerja.id` (NIK: `ADM-001`) · Kata sandi: `AdminNusa2026!`
- **Karyawan (Mode Lokasi)**: `budi.santoso@nusakerja.id` (NIK: `EMP-101`) · Kata sandi: `Karyawan2026!`
- **Karyawan (Mode Selfie)**: `siti.rahma@nusakerja.id` (NIK: `EMP-102`) · Kata sandi: `Karyawan2026!`

## Menjalankan Secara Lokal
1. Salin `.env.example` menjadi `.env` bila ingin mengatur `JWT_SECRET` kustom.
2. Pasang dependensi: `npm install`
3. Jalankan unit test: `npm test`
4. Jalankan server pengembangan: `npm run dev` (berjalan di `http://localhost:3000`)
5. Build produksi: `npm run build` lalu `npm start`
