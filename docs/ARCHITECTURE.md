# Arsitektur Sistem & Keamanan

Dokumen ini merangkum arsitektur database, siklus hidup status (*state machine*), 6 invarian keamanan non-negosiabel, serta panduan cepat mengkustomisasi atau menambah tema UI di masa depan.

## 1. Skema Database PostgreSQL (Drizzle ORM)

Didefinisikan di `src/db/schema.ts` dan di-bootstrap otomatis via `scripts/db-bootstrap.mjs`:

1. **`payment_methods`** — Master metode pembayaran (`QRIS`, `BANK`, `EWALLET`), status `is_maintenance`, `maintenance_note`, dan path privat `qris_image_url`.
2. **`payment_links`** — Tautan pembayaran sementara dengan `token` unik terindeks (`nanoid(21)`), detail produk, `delivery_content` terkunci, `allowed_method_ids` (JSONB), `custom_manual_methods` (JSONB nullable), `status`, `allow_reupload`, dan `expires_at`.
3. **`payment_proofs`** — Relasi **1-to-Many** ke `payment_links`, menyimpan `selected_method_snapshot` (JSONB imutabel saat unggah), `storage_path` (bucket privat), `sender_note`, `admin_note`, `uploaded_at`, dan `reviewed_at`.
4. **`store_settings`** — Baris singleton (`id = 'default'`) untuk `store_name`, `store_tagline`, `support_contact`, `theme_id`, dan default `theme_mode`.

## 2. State Machine Tautan Pembayaran

```mermaid
stateDiagram-v2
    [*] --> PENDING : Admin Generate Link (expires_at = serverNow + 15m)
    PENDING --> EXPIRED : serverNow > expires_at (Evaluasi Server)
    EXPIRED --> PENDING : Admin EXTEND (+15m)
    PENDING --> PENDING : Admin EXTEND (+15m)
    PENDING --> VERIFYING : Customer Upload Proof (Timer Berhenti Permanen)
    VERIFYING --> APPROVED : Admin APPROVE (Server Unlock delivery_content)
    VERIFYING --> REJECTED : Admin REJECT (+ wajib admin_note)
    REJECTED --> VERIFYING : Re-upload (hanya jika allow_reupload=true & serverNow <= expires_at)
```

## 3. Audit 6 Non-Negotiable Security Invariants

| # | Invarian | Implementasi Verifikasi |
|---|---|---|
| 1 | **Zero Data Leakage** | `buildCustomerLinkPayload()` di `src/lib/payment-resolution.ts` secara eksplisit membentuk objek field-per-field tanpa spread DB row dan **tidak menyertakan** key `deliveryContent` pada status `PENDING`, `VERIFYING`, `REJECTED`, maupun `EXPIRED`. |
| 2 | **Server-Side Authority** | Seluruh pengecekan `expires_at` dievaluasi terhadap `new Date()` di server (`resolvePaymentLinkByToken`, `POST /api/pay/[token]/proof`, dan sweep di `GET /api/admin/payment-links`). Client hanya menampilkan countdown tersinkronisasi terhadap `serverTime`. |
| 3 | **Storage Isolation** | Tidak ada penulisan file upload ke filesystem lokal (`/tmp` atau `public/`). Seluruh gambar QRIS dan bukti bayar diunggah langsung ke **Vercel Blob Private** (`access: "private"`, atau fallback Supabase Private Bucket) melalui `src/lib/storage.ts`. Pratinjau admin dibuat on-demand via `GET /api/admin/proofs/[proofId]/signed-url` dan dialirkan melalui `GET /api/media/signed` dengan verifikasi tanda tangan HMAC-SHA256 berumur pendek + verifikasi ulang sesi admin untuk `purpose=proof`. |
| 4 | **Strict Upload Validation** | `src/lib/upload-validation.ts` memvalidasi *magic bytes* asli (`JPEG`, `PNG`, `WebP`) dan ukuran ≤ 3 MB di server, serta menolak SVG, HTML, XML, dan ekstensi palsu. |
| 5 | **Auth Defense-in-Depth** | Lapis 1: Edge `src/middleware.ts` memverifikasi signed HTTP-only JWT cookie (`jose`) untuk `/admin/*` & `/api/admin/*`. Lapis 2: `requireAdmin()` / `requireAdminApi()` dipanggil ulang di setiap Server Component admin dan seluruh Route Handler `/api/admin/*`. Login juga dilindungi rate limiter. |
| 6 | **Anti-Enumeration** | Token tautan dibuat dengan `nanoid(21)` (126 bit entropi kriptografis) dan endpoint publik `/pay/[token]`, `/api/pay/[token]/status`, serta `/api/pay/[token]/proof` dilindungi rate limiter (Upstash Redis + fallback lokal). |

### Hardening Tambahan (Lapisan A + B + C — Zero Config)
- **Anti-Crawling (Lapisan A):** `src/app/robots.ts` (`Disallow: /` untuk seluruh bot termasuk AI crawler & arsip), header global `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet, noimageindex`, dan `<meta name="robots">` global di `src/app/layout.tsx`.
- **Anti-Scraping & Scanner Blocking di Edge (Lapisan B):** `src/lib/bot-guard.ts` + `src/middleware.ts` memblokir probe path klasik (`.env`, `.git`, `wp-admin`, `.php`, `.sql`, traversal) dengan `404` senyap dan memblokir scraper/scanner/headless bot dengan `403` sebelum menyentuh database — tetap ramah browser HP & in-app browser (WhatsApp/Instagram/Telegram).
- **Hardening Klien & Isolasi Header (Lapisan C):** `productionBrowserSourceMaps: false`, `poweredByHeader: false`, `Content-Security-Policy` ketat (`frame-ancestors 'none'`, `object-src 'none'`, `connect-src 'self'`), `Referrer-Policy: no-referrer`, `COOP/CORP: same-origin`, dan `HSTS`.

## 4. Sistem 5 Tema Modular & Cara Kustomisasi

UI dipisahkan total dari logika bisnis melalui **CSS Custom Properties** di `src/styles/`:

- `src/styles/tokens.css` — Skala spacing, tipografi, dan kurva transisi global.
- `src/styles/themes.css` — Definisi 5 tema × 2 mode (Day & Dark = 10 variasi):
  1. `swiss` — **Swiss Ledger** (`Plus Jakarta Sans` + `JetBrains Mono`)
  2. `editorial` — **Atelier Editorial** (`Newsreader` + `DM Sans` + `IBM Plex Mono`)
  3. `nordic` — **Nordic Slate** (`Inter` + `IBM Plex Mono`)
  4. `matcha` — **Studio Organic** (`Outfit` + `Plus Jakarta Sans` + `JetBrains Mono`)
  5. `mono` — **Mono Print** (`Space Grotesk` + `JetBrains Mono`)
- `src/styles/components.css` — Primitif komponen (`.surface`, `.btn`, `.badge`, `.method-option`, `.checkout-grid`, `.queue-layout`).
- `src/config/themes.ts` — Registry metadata dan warna swatch untuk pemilih tema di Admin.

### Cara Mengubah Warna atau Menambah Tema Baru

1. Untuk mengubah warna tema yang sudah ada, edit langsung variabel `--bg-canvas`, `--bg-surface`, `--accent`, dll. pada blok `html[data-theme="<nama>"][data-mode="light|dark"]` di `src/styles/themes.css`.
2. Untuk menambah tema ke-6:
   - Tambahkan ID tema baru ke `themeIdEnum` di `src/db/schema.ts` (dan enum `theme_id` di `scripts/db-bootstrap.mjs`).
   - Daftarkan metadata & swatch di `src/config/themes.ts`.
   - Tambahkan blok CSS `[data-mode="light"]` dan `[data-mode="dark"]` di `src/styles/themes.css`.
