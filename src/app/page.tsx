import { CheckCircle2, CreditCard, ShieldCheck } from "lucide-react";
import { getStoreSettings } from "@/lib/store-settings";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const settings = await getStoreSettings();

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner topbar-inner--checkout">
          <div className="brand-block">
            <span className="brand-name">{settings.storeName}</span>
            {settings.storeTagline && (
              <span className="brand-tagline">{settings.storeTagline}</span>
            )}
          </div>
          <div className="topbar-actions">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="main-container main-container--checkout">
        <section
          className="surface surface-pad stack-lg"
          style={{ marginTop: "var(--space-6)" }}
        >
          <div className="stack-sm">
            <h1 style={{ fontSize: "var(--text-2xl)" }}>{settings.storeName}</h1>
            <p style={{ color: "var(--text-secondary)", maxWidth: "58ch" }}>
              {settings.storeTagline ||
                "Halaman pembayaran resmi untuk menyelesaikan pesanan Anda dengan cepat dan nyaman."}
            </p>
          </div>

          <hr className="divider" />

          <div className="health-grid">
            <div className="detail-box stack-xs">
              <div className="row">
                <CreditCard size={16} strokeWidth={1.9} />
                <strong style={{ fontSize: "var(--text-sm)" }}>
                  1. Periksa Rincian
                </strong>
              </div>
              <p
                style={{
                  fontSize: "var(--text-xs)",
                  color: "var(--text-secondary)",
                }}
              >
                Buka tautan pembayaran dari penjual, lalu cek pesanan, nominal
                transfer, dan pilihan rekening yang tersedia.
              </p>
            </div>

            <div className="detail-box stack-xs">
              <div className="row">
                <ShieldCheck size={16} strokeWidth={1.9} />
                <strong style={{ fontSize: "var(--text-sm)" }}>
                  2. Konfirmasi Bukti
                </strong>
              </div>
              <p
                style={{
                  fontSize: "var(--text-xs)",
                  color: "var(--text-secondary)",
                }}
              >
                Kirim foto atau tangkapan layar bukti transfer langsung di
                halaman pesanan agar segera kami periksa.
              </p>
            </div>

            <div className="detail-box stack-xs">
              <div className="row">
                <CheckCircle2 size={16} strokeWidth={1.9} />
                <strong style={{ fontSize: "var(--text-sm)" }}>
                  3. Terima Pesanan
                </strong>
              </div>
              <p
                style={{
                  fontSize: "var(--text-xs)",
                  color: "var(--text-secondary)",
                }}
              >
                Begitu pembayaran terkonfirmasi, pesanan Anda langsung tersedia
                di halaman yang sama.
              </p>
            </div>
          </div>

          <div className="row-between row-wrap">
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
              Sudah menerima tautan pesanan? Silakan buka tautan tersebut untuk
              melanjutkan pembayaran.
            </p>
            {settings.supportContact && (
              <p
                style={{
                  fontSize: "var(--text-sm)",
                  color: "var(--text-secondary)",
                }}
              >
                Bantuan: <strong>{settings.supportContact}</strong>
              </p>
            )}
          </div>
        </section>
      </main>

      <SiteFooter storeName={settings.storeName} variant="checkout" />
    </div>
  );
}
