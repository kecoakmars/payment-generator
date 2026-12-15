import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { getStoreSettings } from "@/lib/store-settings";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Terms & Policy",
};

export const dynamic = "force-dynamic";

export default async function TermsPolicyPage() {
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
            <h1 style={{ fontSize: "var(--text-xl)" }}>Syarat &amp; Ketentuan</h1>
            <p style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
              Ketentuan penggunaan layanan pembayaran {settings.storeName}.
            </p>
          </div>

          <hr className="divider" />

          <div className="legal-prose">
            <p>
              Dengan melakukan pembayaran melalui halaman resmi{" "}
              <strong>{settings.storeName}</strong>, Anda menyetujui ketentuan di
              bawah ini.
            </p>

            <h2>1. Ketepatan Pembayaran</h2>
            <ul>
              <li>
                Mohon lakukan transfer sesuai nominal dan tujuan rekening atau
                QRIS yang tertera pada halaman pesanan Anda.
              </li>
              <li>
                Lakukan pembayaran sebelum batas waktu yang tercantum berakhir.
                Jangan mengirim dana apabila tautan pembayaran sudah tidak aktif.
              </li>
            </ul>

            <h2>2. Verifikasi &amp; Penyerahan Pesanan</h2>
            <p>
              Setiap bukti transfer yang diunggah akan diperiksa terlebih dahulu.
              Pesanan atau berkas terkait akan diserahkan segera setelah pembayaran
              dinyatakan sesuai.
            </p>

            <h2>3. Pengembalian Dana &amp; Bantuan</h2>
            <p>
              Untuk produk digital, transaksi bersifat final setelah pesanan
              diterima kecuali terdapat kesalahan pengiriman dari pihak penjual.
              Apabila terjadi kendala saat transfer atau konfirmasi, segera hubungi
              kami
              {settings.supportContact ? (
                <>
                  {" "}
                  di <strong>{settings.supportContact}</strong>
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
