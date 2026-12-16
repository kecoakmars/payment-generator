# Changelog

Historis pengerjaan **Temporary Payment Link Generator** secara berurutan dari Modul 1 hingga Modul 4 dan audit verifikasi akhir.

## [1.5.0] — Catatan Pembeli Opsional & Simpan Pengaturan Default Generator

- Menambahkan kolom `buyer_note` (nullable TEXT) pada `payment_proofs` beserta auto-migrasi `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, kolom **Catatan Pembeli (Opsional)** di bawah `No. WhatsApp / Email Pembeli *` pada checkout pelanggan, dan tampilan catatan di Admin Queue.
- Menambahkan kolom `generator_defaults` (nullable JSONB) pada `store_settings` beserta endpoint terproteksi `GET/PUT/DELETE /api/admin/generator-defaults` serta tombol **Simpan Pengaturan** & **Reset** pada `GeneratorPanel` agar admin tidak perlu mengisi ulang data berulang setiap kali membuat tautan pembayaran.

## [1.4.0] — Opsi Durasi Pembayaran Fleksibel & Penghapusan Fitur Extend

- Menambahkan pilihan **Durasi Pembayaran** di Admin Generator (`15 Menit`, `30 Menit`, `1 Jam`, `3 Jam`, `6 Jam`, `12 Jam`, `24 Jam`, atau `Custom` 1–10.080 menit / 7 hari) dengan validasi Zod di `createPaymentLinkSchema` dan perhitungan `expires_at` tetap sepenuhnya berbasis waktu server (`computeExpiryFromNow`).
- Meningkatkan tampilan hitung mundur (`formatCountdown`) agar otomatis menampilkan format `HH:MM:SS` untuk durasi ≥ 1 jam dan `MM:SS` untuk durasi < 1 jam.
- Menghapus fitur perpanjangan durasi (`EXTEND`) secara menyeluruh: endpoint `POST /api/admin/payment-links/[id]/extend`, guard `canExtendFromStatus`, serta tombol & handler di `QueuePanel`.

## [1.3.0] — Hardening Lapisan A+B+C, Copy Humanizer, Kontak Pembeli & Hapus Riwayat

- **Hardening Lapisan A + B + C (Zero Config):** Menambahkan `src/app/robots.ts`, header global `X-Robots-Tag` & `<meta name="robots">` (`noindex, nofollow, noarchive`), Edge probe/bot guard (`src/lib/bot-guard.ts` + `src/middleware.ts`), serta header `CSP`, `Referrer-Policy: no-referrer`, `COOP/CORP: same-origin`, `HSTS`, dan `productionBrowserSourceMaps: false` di `next.config.ts`.
- **Copywriting & Footer Legal:** Menulis ulang teks publik & checkout tanpa membocorkan mekanisme internal, menambahkan footer copyright dinamis + badge `Since 2020 • 100% Terpercaya`, serta halaman aktif `/legal/license`, `/legal/privacy`, dan `/legal/terms`.
- **Kontak Pembeli & Hapus Riwayat:** Mewajibkan input `No. WhatsApp / Email Pembeli` pada unggah bukti transfer, serta menambahkan hapus riwayat satuan (`DELETE /api/admin/payment-links/[id]`) dan massal (`DELETE /api/admin/payment-links`) khusus status selesai/gagal (`APPROVED`, `REJECTED`, `EXPIRED`) beserta pembersihan otomatis objek Private Storage.

## [1.2.0] — Opsi Delivery Content Berupa File Privat (+ OIDC Vercel Blob)

- Menambahkan kolom `delivery_file` (JSONB nullable) pada `payment_links` lengkap dengan auto-migrasi idempoten (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) di `scripts/db-bootstrap.mjs`.
- Menambahkan validator file produk digital sisi server (`src/lib/delivery-validation.ts`, maks 4 MB, validasi magic bytes, tolak HTML/SVG/executable, sanitasi nama file).
- Mendukung 3 mode pengiriman di Admin Generator (`Teks / Link`, `File Privat`, `Teks + File`) melalui `POST /api/admin/payment-links` (`multipart/form-data` & JSON) ke Private Object Storage dengan rollback otomatis bila insert DB gagal.
- Menambahkan endpoint unduhan terkunci server-side `GET /api/pay/[token]/delivery` (strictly hanya terbuka bila `status === 'APPROVED'`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`) dan endpoint pratinjau admin `GET /api/admin/payment-links/[id]/delivery-file`.
- Mendukung deteksi otomatis **Vercel Blob OIDC (`BLOB_STORE_ID`)** di samping `BLOB_READ_WRITE_TOKEN`.

## [1.1.0] — Dukungan Utama Vercel Blob (Private Store) + Signed Media HMAC

- Menambahkan dukungan utama **Vercel Blob Private Store** (`@vercel/blob` dengan `access: "private"`) pada `src/lib/storage.ts` dan deteksi otomatis `BLOB_READ_WRITE_TOKEN` di `src/lib/env.ts` (tetap mempertahankan fallback otomatis ke Supabase Storage Private Bucket).
- Menambahkan generator & verifikator URL bertanda tangan HMAC-SHA256 berumur pendek (`src/lib/signed-media.ts`) serta route streaming `GET /api/media/signed` yang memvalidasi tanda tangan, masa berlaku, prefix path (`qris/` vs `proofs/`), dan memverifikasi ulang sesi HTTP-only cookie admin khusus untuk `purpose=proof`.
- Memperbarui UI Health Check di `/admin`, `.env.example`, `scripts/setup-local.mjs`, `README.md`, `docs/ARCHITECTURE.md`, dan menambahkan test keamanan `signed-media` di `tests/security-invariants.test.ts`.

## [1.0.0] — Implementasi Lengkap Modul 1–4

### Modul 1 — Database Schema, Environment, Auth & 5-Theme Foundation
- Inisialisasi **Next.js 15 (App Router, TypeScript strict)** dengan Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`).
- Definisi 4 tabel PostgreSQL ternormalisasi: `payment_methods`, `payment_links`, `payment_proofs` (1-to-Many), dan `store_settings`.
- Auto-detection alias environment Vercel/Supabase/Neon/Upstash (`src/lib/env.ts`), script auto-bootstrap skema DB (`scripts/db-bootstrap.mjs`), script local setup (`scripts/setup-local.mjs`), dan `.env.example`.
- Implementasi autentikasi admin via signed HTTP-only cookie (`jose` subpath import bebas warning Edge), scrypt / constant-time password verification (`src/lib/auth.ts`), Edge `src/middleware.ts`, rate-limited `/api/auth/login`, `/api/auth/logout`, dan halaman `/login`.
- Sistem desain modular Vanilla CSS (`tokens.css`, `themes.css`, `components.css`) berisi 5 tema × Day/Dark mode dengan anti-flicker script di `src/app/layout.tsx`.
- Verifikasi: `tsc --noEmit`, `npm run lint`, `npm run build` lulus bersih.

### Modul 2 — Admin Generator, Master Payment Methods & Store/Theme Control
- CRUD master `payment_methods` (`/api/admin/payment-methods` & `[id]`) termasuk unggah gambar QRIS bervalidasi magic bytes ke Private Object Storage (`src/lib/storage.ts`).
- Dedicated live maintenance toggle endpoint (`PATCH /api/admin/payment-methods/[id]/maintenance`).
- Endpoint pembuatan tautan pembayaran (`POST /api/admin/payment-links`) dengan validasi Zod, aturan server minimal 1 metode `ACTIVE` (master atau manual sekali pakai), token `nanoid(21)`, dan TTL server `+15 menit`.
- Endpoint `GET/PATCH /api/admin/settings` dengan health check integrasi (DB, Private Storage, Rate Limiter, Auth).
- Implementasi UI Admin Workspace (`/admin`) dengan tab Generator Link + Inline Payment Control, Master Metode, dan Pengaturan Toko & 5 Tema dengan pratinjau instan.
- Verifikasi: `tsc --noEmit`, `npm run lint`, `npm run build` lulus bersih tanpa warning.

### Modul 3 — Customer Resolution, Live Maintenance & Proof Upload
- Layanan resolusi server (`src/lib/payment-resolution.ts`) dengan evaluasi timeout otomatis `PENDING -> EXPIRED`, penghapusan kredensial metode `MAINTENANCE`, pembuatan Signed URL QRIS hanya saat `ACTIVE`, dan perlindungan Zero Data Leakage untuk `delivery_content`.
- Endpoint polling `GET /api/pay/[token]/status` dengan rate limiting dan header `Cache-Control: no-store`.
- Endpoint unggah bukti `POST /api/pay/[token]/proof` dengan rate limiting, validasi magic bytes & ≤ 3 MB, unggah langsung ke Private Bucket, snapshot metode imutabel, transaksi DB atomik (`status = 'VERIFYING'` menghentikan timer permanen), serta rollback file bila transaksi gagal.
- Halaman checkout pelanggan `/pay/[token]` dengan countdown tersinkronisasi waktu server, polling otomatis, salin nominal & nomor rekening 1 klik, serta toggle Day/Dark.
- Verifikasi: `tsc --noEmit`, `npm run lint`, `npm run build` lulus bersih tanpa warning.

### Modul 4 — Admin Verification Queue & Server-Side Unlock
- Guard state machine terpusat (`src/lib/state-machine.ts`).
- Query antrean admin `GET /api/admin/payment-links?status=...` dengan server-side expiry sweep dan riwayat bukti 1-to-Many.
- Endpoint Signed URL on-demand khusus admin (`GET /api/admin/proofs/[proofId]/signed-url`).
- Mutasi keputusan admin: `POST .../approve`, `POST .../reject` (wajib `adminNote`, dukungan re-upload otomatis `+15 menit`), dan `POST .../extend` (`PENDING`/`EXPIRED` → `PENDING +15m`).
- Implementasi penuh `QueuePanel` pada `/admin` dengan panel pratinjau bukti privat berdampingan dengan snapshot metode dan kontrol keputusan.
- Verifikasi: `tsc --noEmit`, `npm run lint`, `npm run build` lulus bersih tanpa warning.

### Audit Keamanan, Pengujian Otomatis & Verifikasi Akhir
- Penambahan test suite `tests/security-invariants.test.ts` (Vitest) memverifikasi seluruh 6 invarian keamanan, state machine, validasi magic bytes, auth cryptography, dan rate limiter fallback.
- Audit statis codebase untuk memastikan nol kebocoran `delivery_content`, 100% proteksi `requireAdminApi()`, dan nol penulisan file lokal.
- Pengujian runtime live (auth guard, 401 API, login cookie, dan pemeriksaan visual 5 tema Day/Dark di browser).
