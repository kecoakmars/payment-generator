# Temporary Payment Link Generator

Aplikasi **Temporary Payment Link Generator** siap produksi untuk **Vercel**, dibangun dengan **Next.js 15 (App Router, TypeScript strict)**, **Drizzle ORM (PostgreSQL / Neon)**, **Vercel Blob Private Store** *(dengan fallback otomatis ke Supabase Storage jika digunakan)*, **Upstash Redis Rate Limiting** (dengan fallback lokal), serta **5 Tema Modular (masing-masing dengan Day & Dark Mode)** dan kustomisasi nama toko.

## Fitur Utama

- **Admin Workspace (`/admin`)**:
  - **Generator Tautan Sementara**: Buat tautan `/pay/[token]` acak (`nanoid(21)`) dengan pilihan durasi pembayaran fleksibel (preset 15 menit–24 jam atau custom hingga 7 hari berbasis waktu server), disertai aturan wajib minimal 1 metode `ACTIVE`.
  - **Kontrol Pembayaran Inline & Live Maintenance**: Aktif/nonaktifkan mode maintenance pada metode master (`QRIS`, `BANK`, `EWALLET`) secara langsung — perubahan otomatis terkunci di halaman pelanggan `PENDING` beserta penghapusan kredensial dari payload.
  - **Metode Manual Sekali Pakai**: Tambahkan rekening/e-wallet khusus untuk satu order tanpa menyimpannya ke master.
  - **Antrean Verifikasi**: Filter status (`PENDING`, `VERIFYING`, `APPROVED`, `REJECTED`, `EXPIRED`), pratinjau bukti transfer via **Signed URL on-demand berumur pendek**, keputusan `APPROVE` / `REJECT`, serta hapus riwayat pesanan berhasil/gagal.
  - **Identitas Toko & 5 Tema Global**: Ubah nama toko, tagline, kontak bantuan, serta pilih 1 dari 5 tema (`Swiss Ledger`, `Atelier Editorial`, `Nordic Slate`, `Studio Organic`, `Mono Print`) dengan pratinjau instan dan dukungan **Day & Dark mode** untuk Admin maupun Pelanggan.
- **Customer Checkout (`/pay/[token]`)**:
  - Hitung mundur tersinkronisasi ke waktu server (`serverTime`), auto-polling status & perubahan maintenance, salin nominal/rekening 1 klik, serta unggah bukti transfer bervalidasi **magic bytes** (JPG/PNG/WebP, maks 3 MB).
  - **Zero Data Leakage**: `delivery_content` tidak pernah dikirim ke client dalam status apa pun selain `APPROVED`.

## Deploy Cepat di Vercel (100% dari Dashboard Vercel, ~2 Menit)

1. **Import repository** ini ke [Vercel](https://vercel.com).
2. Di tab **Storage** (atau **Marketplace**) Vercel:
   - Klik **Create Database → Neon (PostgreSQL)** — otomatis mengisi `DATABASE_URL` / `POSTGRES_URL`.
   - Klik **Create Store → Vercel Blob** dan pilih mode **Private** — otomatis mengisi `BLOB_READ_WRITE_TOKEN`.
   - *(Opsional)* Tambahkan **Upstash Redis** untuk rate limiting terdistribusi.
3. Tambahkan hanya **2 environment variable** di Vercel **Settings → Environment Variables**:
   - `ADMIN_PASSWORD` *(atau `ADMIN_PASSWORD_HASH` format `scrypt$...`)*
   - `AUTH_SESSION_SECRET` *(minimal 32 karakter acak)*
4. Klik **Deploy**:
   - Semua 4 tabel PostgreSQL & `store_settings` default dibuat otomatis saat build (`scripts/db-bootstrap.mjs`).
   - Seluruh gambar QRIS dan bukti bayar langsung tersimpan di **Vercel Blob Private** dan hanya diakses via Signed URL HMAC berumur pendek (`/api/media/signed`).

## Pengembangan Lokal

```bash
# 1. Install dependencies
npm install

# 2. Buat .env.local dengan secret acak & hash password admin otomatis
npm run setup

# 3. Isi DATABASE_URL (Neon/Postgres) dan BLOB_READ_WRITE_TOKEN (Vercel Blob Private)
#    di .env.local, lalu jalankan bootstrap tabel PostgreSQL:
npm run db:bootstrap

# 4. Jalankan development server
npm run dev
```

## Skrip Verifikasi

```bash
npm run typecheck   # npx tsc --noEmit
npm run lint        # next lint
npm run test        # vitest run (uji 6 Security Invariants & State Machine)
npm run build       # auto-bootstrap DB opsional + next build
npm run verify      # jalankan seluruh verifikasi sekaligus
```

## Dokumentasi Lanjutan

- [Arsitektur, Skema DB, Invarian Keamanan & Panduan Kustomisasi Tema](docs/ARCHITECTURE.md)
- [Historis Pengembangan per Modul (Changelog)](docs/CHANGELOG.md)
