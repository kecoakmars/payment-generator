"use client";

import { useEffect, useState } from "react";
import { Check, CheckCircle2, Moon, Save, Sun, XCircle } from "lucide-react";
import { THEME_LIST } from "@/config/themes";
import { useTheme } from "@/components/theme-provider";
import type { ThemeId, ThemeMode } from "@/db/schema";
import type { AdminHealthDTO, AdminStoreSettingsDTO } from "./types";

export function SettingsPanel({
  initialSettings,
  onSettingsSaved,
}: {
  initialSettings: AdminStoreSettingsDTO;
  onSettingsSaved: (saved: AdminStoreSettingsDTO) => void;
}) {
  const { setThemeId, setMode, clearModeOverride } = useTheme();
  const [storeName, setStoreName] = useState(initialSettings.storeName);
  const [storeTagline, setStoreTagline] = useState(
    initialSettings.storeTagline ?? ""
  );
  const [supportContact, setSupportContact] = useState(
    initialSettings.supportContact ?? ""
  );
  const [selectedTheme, setSelectedTheme] = useState<ThemeId>(
    initialSettings.themeId
  );
  const [selectedMode, setSelectedMode] = useState<ThemeMode>(
    initialSettings.themeMode
  );

  const [health, setHealth] = useState<AdminHealthDTO | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { health?: AdminHealthDTO } | null) => {
        if (active && data?.health) {
          setHealth(data.health);
        }
      })
      .catch(() => {
        // Non-blocking health check
      });
    return () => {
      active = false;
    };
  }, []);

  function handleSelectTheme(id: ThemeId) {
    setSelectedTheme(id);
    setThemeId(id); // Instant live preview across the entire page
  }

  function handleSelectMode(mode: ThemeMode) {
    setSelectedMode(mode);
    setMode(mode === "DARK" ? "dark" : "light", false);
  }

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeName: storeName.trim(),
          storeTagline: storeTagline.trim() || null,
          supportContact: supportContact.trim() || null,
          themeId: selectedTheme,
          themeMode: selectedMode,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        settings?: AdminStoreSettingsDTO;
        error?: string;
      };

      if (!res.ok || !data.settings) {
        setError(data.error || "Gagal menyimpan pengaturan toko.");
        return;
      }

      clearModeOverride(data.settings.themeMode === "DARK" ? "dark" : "light");
      setThemeId(data.settings.themeId);
      onSettingsSaved(data.settings);
      setSuccess(
        "Pengaturan toko & tema berhasil disimpan. Berlaku global untuk Admin dan Halaman Pelanggan."
      );
    } catch {
      setError("Koneksi terputus saat menyimpan pengaturan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack-lg">
      {/* Integration Health Check */}
      <section className="surface">
        <div className="surface-header">
          <div>
            <h2 className="surface-title">Status Integrasi Lingkungan</h2>
            <p className="surface-subtitle">
              Deteksi otomatis variabel lingkungan Vercel (Neon/Postgres, Vercel Blob Private, Supabase, dan Upstash).
            </p>
          </div>
        </div>
        <div className="surface-pad">
          <div className="health-grid">
            <HealthItem
              label="PostgreSQL Database"
              ok={health?.database.ok}
              detail={
                health
                  ? health.database.ok
                    ? "Terhubung"
                    : health.database.error || "Belum dikonfigurasi"
                  : "Memeriksa..."
              }
            />
            <HealthItem
              label="Private Object Storage"
              ok={health?.storage.ok}
              detail={
                health
                  ? health.storage.ok
                    ? health.storage.provider === "vercel-blob"
                      ? "Vercel Blob (Private) aktif"
                      : `Supabase Private: ${health.storage.bucket}`
                    : health.storage.error || "Belum dikonfigurasi"
                  : "Memeriksa..."
              }
            />
            <HealthItem
              label="Rate Limiter"
              ok={true}
              detail={
                health
                  ? health.redis.mode === "upstash"
                    ? "Upstash Redis aktif"
                    : "In-Memory Fallback (Dev)"
                  : "Memeriksa..."
              }
            />
            <HealthItem
              label="Admin Session Auth"
              ok={health?.auth.ok}
              detail={
                health
                  ? health.auth.ok
                    ? "HTTP-Only Cookie aktif"
                    : "Periksa AUTH_SESSION_SECRET"
                  : "Memeriksa..."
              }
            />
          </div>
        </div>
      </section>

      {/* Branding & 5-Theme Selector */}
      <form onSubmit={handleSave} className="surface">
        <div className="surface-header">
          <div>
            <h2 className="surface-title">Identitas Toko &amp; 5 Tema Global</h2>
            <p className="surface-subtitle">
              Klik tema atau mode untuk melihat pratinjau langsung sebelum disimpan.
            </p>
          </div>
        </div>

        <div className="surface-pad stack-lg">
          {error && <div className="callout callout--error">{error}</div>}
          {success && <div className="callout callout--success">{success}</div>}

          <div className="grid-2">
            <div className="field">
              <label htmlFor="set-store-name" className="field-label">
                Nama Toko
              </label>
              <input
                id="set-store-name"
                className="input"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Nama Toko Anda"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="set-support" className="field-label">
                Kontak Bantuan (Opsional)
              </label>
              <input
                id="set-support"
                className="input"
                value={supportContact}
                onChange={(e) => setSupportContact(e.target.value)}
                placeholder="Contoh: WA 0812-xxxx / @admin_toko"
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="set-tagline" className="field-label">
              Tagline Toko (Opsional)
            </label>
            <input
              id="set-tagline"
              className="input"
              value={storeTagline}
              onChange={(e) => setStoreTagline(e.target.value)}
              placeholder="Deskripsi singkat yang tampil di header halaman bayar"
            />
          </div>

          <hr className="divider" />

          {/* Default Day/Dark Mode */}
          <div className="field">
            <span className="field-label">
              Mode Bawaan (Semua Tema Mendukung Day &amp; Dark)
            </span>
            <div className="row-wrap">
              <button
                type="button"
                className={`btn ${
                  selectedMode === "LIGHT" ? "btn-primary" : "btn-secondary"
                }`}
                onClick={() => handleSelectMode("LIGHT")}
              >
                <Sun size={15} />
                <span>Day Mode (Terang)</span>
              </button>
              <button
                type="button"
                className={`btn ${
                  selectedMode === "DARK" ? "btn-primary" : "btn-secondary"
                }`}
                onClick={() => handleSelectMode("DARK")}
              >
                <Moon size={15} />
                <span>Dark Mode (Gelap)</span>
              </button>
            </div>
            <span className="field-hint">
              Pelanggan tetap dapat mengganti Day/Dark melalui tombol di sudut kanan atas.
            </span>
          </div>

          {/* 5 Curated Themes */}
          <div className="field">
            <span className="field-label">Pilih Tema Tampilan (5 Tema × Day/Dark)</span>
            <div className="theme-grid">
              {THEME_LIST.map((theme) => {
                const isSelected = selectedTheme === theme.id;
                const palette =
                  selectedMode === "DARK"
                    ? theme.swatches.dark
                    : theme.swatches.light;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    className="theme-card"
                    data-selected={isSelected}
                    onClick={() => handleSelectTheme(theme.id)}
                  >
                    <div className="row-between">
                      <div>
                        <strong style={{ fontSize: "var(--text-sm)" }}>
                          {theme.name}
                        </strong>
                        <p
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {theme.subtitle}
                        </p>
                      </div>
                      {isSelected && (
                        <Check
                          size={16}
                          strokeWidth={2.4}
                          style={{ color: "var(--accent)", flexShrink: 0 }}
                        />
                      )}
                    </div>

                    <div className="swatch-row" aria-hidden="true">
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: palette.bg }}
                        title="Canvas"
                      />
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: palette.surface }}
                        title="Surface"
                      />
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: palette.accent }}
                        title="Accent"
                      />
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: palette.text }}
                        title="Text"
                      />
                    </div>

                    <p
                      style={{
                        fontSize: "var(--text-xs)",
                        color: "var(--text-secondary)",
                        lineHeight: 1.45,
                      }}
                    >
                      {theme.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="row-between row-wrap">
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
              Kustomisasi lebih lanjut tersedia di{" "}
              <code className="mono">src/styles/themes.css</code> dan{" "}
              <code className="mono">src/config/themes.ts</code>.
            </span>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={15} />
              <span>{saving ? "Menyimpan..." : "Simpan Pengaturan"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function HealthItem({
  label,
  ok,
  detail,
}: {
  label: string;
  ok: boolean | undefined;
  detail: string;
}) {
  return (
    <div className="detail-box stack-xs">
      <div className="row-between">
        <strong style={{ fontSize: "var(--text-xs)" }}>{label}</strong>
        {ok === true ? (
          <CheckCircle2
            size={15}
            style={{ color: "var(--status-approved-fg)" }}
          />
        ) : ok === false ? (
          <XCircle size={15} style={{ color: "var(--status-rejected-fg)" }} />
        ) : null}
      </div>
      <span
        style={{
          fontSize: "var(--text-xs)",
          color: "var(--text-secondary)",
          wordBreak: "break-word",
        }}
      >
        {detail}
      </span>
    </div>
  );
}
