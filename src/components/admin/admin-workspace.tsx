"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  Inbox,
  Link2,
  LogOut,
  Palette,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";
import { GeneratorPanel } from "./generator-panel";
import { MethodsPanel } from "./methods-panel";
import { QueuePanel } from "./queue-panel";
import { SettingsPanel } from "./settings-panel";
import type { GeneratorDefaults } from "@/db/schema";
import type { AdminPaymentMethodDTO, AdminStoreSettingsDTO } from "./types";

type AdminTab = "generator" | "queue" | "methods" | "settings";

export function AdminWorkspace({
  adminUsername,
  initialSettings,
  initialMethods,
  initialGeneratorDefaults,
}: {
  adminUsername: string;
  initialSettings: AdminStoreSettingsDTO;
  initialMethods: AdminPaymentMethodDTO[];
  initialGeneratorDefaults: GeneratorDefaults | null;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTab>("generator");
  const [settings, setSettings] =
    useState<AdminStoreSettingsDTO>(initialSettings);
  const [methods, setMethods] =
    useState<AdminPaymentMethodDTO[]>(initialMethods);
  const [generatorDefaults, setGeneratorDefaults] =
    useState<GeneratorDefaults | null>(initialGeneratorDefaults);
  const [queueRefreshSignal, setQueueRefreshSignal] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  const refreshMethods = useCallback(async () => {
    const res = await fetch("/api/admin/payment-methods", {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as { methods?: AdminPaymentMethodDTO[] };
    if (data.methods) {
      setMethods(data.methods);
    }
  }, []);

  const handleMethodUpdated = useCallback((updated: AdminPaymentMethodDTO) => {
    setMethods((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }, []);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-block">
            <span className="brand-name">{settings.storeName}</span>
            <span className="brand-tagline">
              Panel Admin · Operator: {adminUsername}
            </span>
          </div>

          <div className="topbar-actions">
            <ThemeToggle />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              <LogOut size={14} />
              <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        <nav className="admin-tabs" aria-label="Menu Admin">
          <button
            type="button"
            className="admin-tab"
            data-active={activeTab === "generator"}
            onClick={() => setActiveTab("generator")}
          >
            <Link2 size={15} />
            <span>Generator Link</span>
          </button>

          <button
            type="button"
            className="admin-tab"
            data-active={activeTab === "queue"}
            onClick={() => {
              setActiveTab("queue");
              setQueueRefreshSignal((n) => n + 1);
            }}
          >
            <Inbox size={15} />
            <span>Antrean Verifikasi</span>
          </button>

          <button
            type="button"
            className="admin-tab"
            data-active={activeTab === "methods"}
            onClick={() => setActiveTab("methods")}
          >
            <CreditCard size={15} />
            <span>Metode Pembayaran ({methods.length})</span>
          </button>

          <button
            type="button"
            className="admin-tab"
            data-active={activeTab === "settings"}
            onClick={() => setActiveTab("settings")}
          >
            <Palette size={15} />
            <span>Toko &amp; 5 Tema</span>
          </button>
        </nav>

        {activeTab === "generator" && (
          <GeneratorPanel
            methods={methods}
            savedDefaults={generatorDefaults}
            onDefaultsSaved={setGeneratorDefaults}
            onMethodUpdated={handleMethodUpdated}
            onLinkCreated={() => setQueueRefreshSignal((n) => n + 1)}
          />
        )}

        {activeTab === "queue" && (
          <QueuePanel refreshSignal={queueRefreshSignal} />
        )}

        {activeTab === "methods" && (
          <MethodsPanel
            methods={methods}
            onRefresh={refreshMethods}
            onMethodUpdated={handleMethodUpdated}
          />
        )}

        {activeTab === "settings" && (
          <SettingsPanel
            initialSettings={settings}
            onSettingsSaved={(saved) => setSettings(saved)}
          />
        )}
      </main>

      <SiteFooter storeName={settings.storeName} variant="admin" />
    </div>
  );
}
