# Security Specification & Threat Model — NusaKerja

## 1. Data Invariants
1. Karyawan hanya boleh membaca profil, absensi, pengajuan cuti, dan slip gaji miliknya sendiri (`employeeUid == request.auth.uid`).
2. Karyawan dilarang menaikkan hak akses (`role`), mengubah gaji pokok (`baseSalary`), atau menyetujui/menerbitkan slip gaji (`status: 'Terbit'`) serta pengajuan cutinya sendiri (`status: 'Disetujui'`).
3. Hanya Admin terverifikasi (`email_verified == true` atau dokumen `/admins/{uid}`) yang dapat mengelola seluruh karyawan, memverifikasi absensi, menyetujui izin/cuti, mengubah pengaturan geofence, dan menerbitkan slip gaji.
4. Setiap dokumen baru wajib memiliki struktur field yang ketat (`hasAll` + `hasOnly`), validasi panjang string, ID alfanumerik aman, dan timestamp server (`request.time`).
5. Koleksi yang tidak didefinisikan secara eksplisit ditolak secara default (`allow read, write: if false`).

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated `get` on `/employees/emp_1` -> Denied (Master Gate).
2. Employee updating own `role` from `employee` to `admin` on `/employees/{uid}` -> Denied (Immortal/Tiered fields).
3. Employee injecting shadow field `isAdmin: true` on `/employees/{uid}` -> Denied (`hasOnly`).
4. Employee creating `/attendance/att_1` with another employee's `employeeUid` -> Denied (Identity Integrity).
5. Employee creating `/attendance/att_1` with `verificationStatus: 'Disetujui'` directly -> Denied (State validation).
6. Employee updating `/leave_requests/req_1` to `status: 'Disetujui'` -> Denied (Tier 2 restriction).
7. Employee reading another employee's `/payslips/slip_2` -> Denied (PII/Financial Isolation).
8. Employee creating or publishing `/payslips/slip_2` -> Denied (Admin only).
9. Employee modifying `/settings/default` office radius -> Denied (Admin only).
10. Unverified email user claiming bootstrapped admin access -> Denied (`email_verified == true` check).
11. Resource poisoning with 10KB document ID `/attendance/<10KB>` -> Denied (`isValidId` <= 128 chars).
12. Blanket `list` query on `/payslips` by employee without matching ownership -> Denied (`resource.data.employeeUid == request.auth.uid`).
