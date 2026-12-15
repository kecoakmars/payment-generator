import Link from "next/link";
import { getStoreSettings } from "@/lib/store-settings";
import { ThemeToggle } from "@/components/theme-toggle";

export default async function PayNotFoundPage() {
  const settings = await getStoreSettings();

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner topbar-inner--checkout">
          <Link href="/" className="brand-block">
            <span className="brand-name">{settings.storeName}</span>
          </Link>
          <div className="topbar-actions">
            <ThemeToggle compact />
          </div>
        </div>
      </header>
      <main className="main-container main-container--auth">
        <section className="surface surface-pad stack-sm">
          <h1 style={{ fontSize: "var(--text-xl)" }}>
            Tautan Pembayaran Tidak Ditemukan
          </h1>
          <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
            Pastikan URL tautan pembayaran yang Anda buka sudah benar atau minta
            tautan baru kepada penjual.
          </p>
          {settings.supportContact && (
            <p style={{ fontSize: "var(--text-sm)" }}>
              Bantuan: <strong>{settings.supportContact}</strong>
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
