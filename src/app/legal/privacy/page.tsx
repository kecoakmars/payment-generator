import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getStoreSettings } from "@/lib/store-settings";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Privacy Policy",
};

export const dynamic = "force-dynamic";

export default async function PrivacyPolicyPage() {
  const settings = await getStoreSettings();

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
            <h1 style={{ fontSize: "var(--text-xl)" }}>Kebijakan Privasi</h1>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
              Berlaku untuk seluruh transaksi di {settings.storeName}.
            </p>
          </div>

          <hr className="divider" />

          <div className="legal-prose">
            <p>
              <strong>{settings.storeName}</strong> menjaga kerahasiaan data
              transaksi setiap pelanggan. Kami hanya mengumpulkan informasi yang
              benar-benar diperlukan untuk memeriksa pembayaran dan menyerahkan
              pesanan Anda.
            </p>

            <h2>1. Informasi yang Kami Terima</h2>
            <ul>
              <li>
                Bukti transfer dan catatan singkat yang Anda unggah saat
                melakukan konfirmasi pembayaran.
              </li>
              <li>
                Rincian pesanan seperti nama item, nominal, dan metode pembayaran
                yang dipilih.
              </li>
            </ul>

            <h2>2. Penggunaan &amp; Perlindungan Data</h2>
            <p>
              Bukti transfer hanya diperiksa oleh pengelola toko untuk mencocokkan
              pembayaran Anda. Kami tidak membagikan, menjual, atau mempublikasikan
              bukti transfer maupun data pesanan kepada pihak ketiga di luar
              keperluan penyelesaian transaksi atau kewajiban hukum yang berlaku.
            </p>

            <h2>3. Kontak Privasi</h2>
            <p>
              Jika Anda memiliki pertanyaan terkait data transaksi Anda, silakan
              hubungi kami
              {settings.supportContact ? (
                <>
                  {" "}
                  melalui <strong>{settings.supportContact}</strong>
                </>
              ) : (
                " melalui kontak resmi penjual"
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
