import Link from "next/link";
import { ArrowRight, Lock, ShieldCheck, Timer } from "lucide-react";
import { getStoreSettings } from "@/lib/store-settings";
import { ThemeToggle } from "@/components/theme-toggle";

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
            <Link href="/login" className="btn btn-primary btn-sm">
              <span>Admin Login</span>
              <ArrowRight size={14} strokeWidth={2} />
            </Link>
          </div>
        </div>
      </header>

      <main className="main-container main-container--checkout">
        <section className="surface surface-pad stack-lg" style={{ marginTop: "var(--space-6)" }}>
          <div className="stack-sm">
            <h1 style={{ fontSize: "var(--text-2xl)" }}>{settings.storeName}</h1>
            <p style={{ color: "var(--text-secondary)", maxWidth: "60ch" }}>
              {settings.storeTagline ||
                "Portal tautan pembayaran sementara dengan verifikasi bukti transfer privat dan pembukaan konten produk langsung dari server."}
            </p>
          </div>

          <hr className="divider" />

          <div className="health-grid">
            <div className="detail-box stack-xs">
              <div className="row">
                <Timer size={16} strokeWidth={1.9} />
                <strong style={{ fontSize: "var(--text-sm)" }}>Masa Berlaku 15 Menit</strong>
              </div>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                Setiap tautan pembayaran dikontrol waktu server dan berhenti otomatis saat bukti transfer diterima.
              </p>
            </div>

            <div className="detail-box stack-xs">
              <div className="row">
                <Lock size={16} strokeWidth={1.9} />
                <strong style={{ fontSize: "var(--text-sm)" }}>Penyimpanan Bukti Privat</strong>
              </div>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                Seluruh bukti transfer disimpan pada bucket privat dan hanya diakses melalui Signed URL berumur pendek.
              </p>
            </div>

            <div className="detail-box stack-xs">
              <div className="row">
                <ShieldCheck size={16} strokeWidth={1.9} />
                <strong style={{ fontSize: "var(--text-sm)" }}>Server-Side Content Lock</strong>
              </div>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                Konten produk hanya dikirim dari server setelah pembayaran disetujui secara resmi oleh admin.
              </p>
            </div>
          </div>

          <div className="row-between row-wrap">
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
              Memiliki tautan pembayaran? Buka langsung URL{" "}
              <span className="mono">/pay/&lt;token&gt;</span> yang dikirimkan oleh penjual.
            </p>
            <Link href="/admin" className="btn btn-secondary">
              Buka Dashboard Admin
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
