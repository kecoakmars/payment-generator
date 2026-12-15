import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getStoreSettings } from "@/lib/store-settings";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "License",
};

export const dynamic = "force-dynamic";

export default async function LicensePage() {
  const settings = await getStoreSettings();
  const year = new Date().getFullYear();

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner topbar-inner--checkout">
          <Link href="/" className="brand-block">
            <span className="brand-name">{settings.storeName}</span>
            {settings.storeTagline && (
              <span className="brand-tagline">{settings.storeTagline}</span>
            )}
          </Link>
          <div className="topbar-actions">
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="main-container main-container--checkout">
        <section className="surface surface-pad stack-md">
          <div>
            <Link href="/" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0 }}>
              <ArrowLeft size={14} />
              <span>Kembali</span>
            </Link>
          </div>

          <div className="stack-xs">
            <h1 style={{ fontSize: "var(--text-xl)" }}>Lisensi &amp; Hak Cipta</h1>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
              &copy; {year} {settings.storeName}. Seluruh hak cipta dilindungi.
            </p>
          </div>

          <hr className="divider" />

          <div className="legal-prose">
            <p>
              Seluruh produk, berkas, tautan, dan layanan yang dikirim melalui{" "}
              <strong>{settings.storeName}</strong> dilindungi oleh ketentuan hak
              cipta dan hanya ditujukan untuk pembeli yang sah.
            </p>

            <h2>1. Hak Penggunaan Pembeli</h2>
            <p>
              Setelah pembayaran terkonfirmasi, pembeli memperoleh lisensi
              non-eksklusif untuk menggunakan produk sesuai deskripsi yang tertera
              pada halaman pesanan.
            </p>

            <h2>2. Batasan Distribusi</h2>
            <ul>
              <li>
                Pembeli tidak diperkenankan menjual kembali, membagikan ulang ke
                publik, atau mengklaim produk sebagai karya sendiri tanpa izin
                tertulis dari {settings.storeName}.
              </li>
              <li>
                Akses atau kode lisensi yang diberikan bersifat pribadi untuk
                pembeli yang bersangkutan.
              </li>
            </ul>

            <h2>3. Pertanyaan Lisensi</h2>
            <p>
              Untuk kebutuhan lisensi komersial tambahan atau kerja sama, silakan
              hubungi tim kami
              {settings.supportContact ? (
                <>
                  {" "}
                  melalui <strong>{settings.supportContact}</strong>
                </>
              ) : (
                " melalui saluran komunikasi resmi penjual"
              )}
              .
            </p>
          </div>
        </section>
      </main>

      <SiteFooter storeName={settings.storeName} variant="checkout" />
    </div>
  );
}
