import Link from "next/link";
import type { Metadata } from "next";
import { getStoreSettings } from "@/lib/store-settings";
import { ThemeToggle } from "@/components/theme-toggle";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Admin Login",
};

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [settings, params] = await Promise.all([
    getStoreSettings(),
    searchParams,
  ]);
  const nextPath = typeof params.next === "string" ? params.next : "/admin";

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner topbar-inner--checkout">
          <Link href="/" className="brand-block">
            <span className="brand-name">{settings.storeName}</span>
            <span className="brand-tagline">Akses Operator</span>
          </Link>
          <div className="topbar-actions">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="main-container main-container--auth">
        <section className="surface surface-pad stack-md">
          <div className="stack-xs">
            <h1 style={{ fontSize: "var(--text-xl)" }}>Masuk Panel Admin</h1>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
              Kelola metode pembayaran, buat tautan sementara, dan verifikasi bukti transfer.
            </p>
          </div>

          <LoginForm nextPath={nextPath} />
        </section>
      </main>
    </div>
  );
}
