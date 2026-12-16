"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FileUp,
  Link2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import {
  formatDateTimeId,
  formatDurationLabel,
  formatFileSize,
  formatIdr,
  MAX_PAYMENT_DURATION_MINUTES,
  MIN_PAYMENT_DURATION_MINUTES,
  PAYMENT_DURATION_PRESETS,
} from "@/lib/format";
import {
  DELIVERY_FILE_ACCEPT_ATTR,
  MAX_DELIVERY_FILE_BYTES,
} from "@/lib/delivery-validation";
import type { GeneratorDefaults } from "@/db/schema";
import type { AdminPaymentMethodDTO } from "./types";

type DeliveryMode = "text" | "file" | "both";

const DEFAULT_TNC_TEXT =
  "Pembayaran bersifat final setelah konten digital berhasil dibuka. Pastikan nominal transfer sesuai.";

interface ManualMethodDraft {
  draftId: string;
  category: "BANK" | "EWALLET";
  providerName: string;
  accountNumber: string;
  accountName: string;
}

interface GeneratedLinkResult {
  id: string;
  token: string;
  path: string;
  productName: string;
  price: number;
  status: string;
  expiresAt: string;
  durationLabel: string;
}

function getDurationStateFromMinutes(minutes: number | undefined): {
  preset: string;
  custom: string;
} {
  const safe = minutes && minutes >= 1 ? minutes : 15;
  const isPreset = PAYMENT_DURATION_PRESETS.some((p) => p.minutes === safe);
  return isPreset
    ? { preset: String(safe), custom: "45" }
    : { preset: "custom", custom: String(safe) };
}

function mapSavedManualsToDrafts(
  saved: GeneratorDefaults | null
): ManualMethodDraft[] {
  if (!saved?.customManualMethods?.length) return [];
  return saved.customManualMethods.map((m, idx) => ({
    draftId: `saved-${idx}-${m.providerName}`,
    category: m.category,
    providerName: m.providerName,
    accountNumber: m.accountNumber,
    accountName: m.accountName,
  }));
}

export function GeneratorPanel({
  methods,
  savedDefaults,
  onDefaultsSaved,
  onMethodUpdated,
  onLinkCreated,
}: {
  methods: AdminPaymentMethodDTO[];
  savedDefaults: GeneratorDefaults | null;
  onDefaultsSaved: (defaults: GeneratorDefaults | null) => void;
  onMethodUpdated: (updated: AdminPaymentMethodDTO) => void;
  onLinkCreated: () => void;
}) {
  const initialDur = getDurationStateFromMinutes(
    savedDefaults?.durationMinutes
  );

  const [productName, setProductName] = useState(
    savedDefaults?.productName ?? ""
  );
  const [productType, setProductType] = useState(
    savedDefaults ? savedDefaults.productType : "Produk Digital"
  );
  const [description, setDescription] = useState(
    savedDefaults?.description ?? ""
  );
  const [price, setPrice] = useState(
    savedDefaults?.price ? String(savedDefaults.price) : ""
  );
  const [durationPreset, setDurationPreset] = useState<string>(
    initialDur.preset
  );
  const [customDurationMinutes, setCustomDurationMinutes] = useState(
    initialDur.custom
  );
  const [tnc, setTnc] = useState(
    savedDefaults ? savedDefaults.tnc : DEFAULT_TNC_TEXT
  );
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("text");
  const [deliveryContent, setDeliveryContent] = useState(
    savedDefaults?.deliveryContent ?? ""
  );
  const [deliveryFile, setDeliveryFile] = useState<File | null>(null);
  const deliveryFileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (savedDefaults) {
      const existingIds = new Set(methods.map((m) => m.id));
      return savedDefaults.allowedMethodIds.filter((id) => existingIds.has(id));
    }
    return methods.filter((m) => !m.isMaintenance).map((m) => m.id);
  });
  const [manualMethods, setManualMethods] = useState<ManualMethodDraft[]>(() =>
    mapSavedManualsToDrafts(savedDefaults)
  );
  const [manualCategory, setManualCategory] = useState<"BANK" | "EWALLET">(
    "BANK"
  );
  const [manualProvider, setManualProvider] = useState("");
  const [manualNumber, setManualNumber] = useState("");
  const [manualAccountName, setManualAccountName] = useState("");

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [maintenanceNoteDrafts, setMaintenanceNoteDrafts] = useState<
    Record<string, string>
  >({});

  const [savingDefaults, setSavingDefaults] = useState(false);
  const [defaultsNotice, setDefaultsNotice] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedLinkResult | null>(null);

  const activeSelectedCount = useMemo(() => {
    const activeMasters = methods.filter(
      (m) => selectedIds.includes(m.id) && !m.isMaintenance
    ).length;
    return activeMasters + manualMethods.length;
  }, [methods, selectedIds, manualMethods]);

  function toggleMethodSelection(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleInlineToggleMaintenance(method: AdminPaymentMethodDTO) {
    setTogglingId(method.id);
    setError(null);
    const nextMaintenance = !method.isMaintenance;
    const note =
      maintenanceNoteDrafts[method.id] ??
      method.maintenanceNote ??
      "Sedang dalam pemeliharaan sementara.";

    try {
      const res = await fetch(
        `/api/admin/payment-methods/${method.id}/maintenance`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            isMaintenance: nextMaintenance,
            maintenanceNote: nextMaintenance ? note : null,
          }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        method?: AdminPaymentMethodDTO;
        error?: string;
      };

      if (!res.ok || !data.method) {
        setError(data.error || "Gagal mengubah status maintenance.");
        return;
      }

      onMethodUpdated({
        ...method,
        isMaintenance: data.method.isMaintenance,
        maintenanceNote: data.method.maintenanceNote,
        updatedAt: data.method.updatedAt,
      });
    } catch {
      setError("Gagal terhubung ke server saat mengubah status maintenance.");
    } finally {
      setTogglingId(null);
    }
  }

  function handleAddManualMethod() {
    setError(null);
    if (
      !manualProvider.trim() &&
      !manualNumber.trim() &&
      !manualAccountName.trim()
    ) {
      return;
    }

    setManualMethods((prev) => [
      ...prev,
      {
        draftId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        category: manualCategory,
        providerName:
          manualProvider.trim() ||
          (manualCategory === "BANK" ? "Transfer Bank" : "E-Wallet"),
        accountNumber: manualNumber.trim(),
        accountName: manualAccountName.trim(),
      },
    ]);

    setManualProvider("");
    setManualNumber("");
    setManualAccountName("");
  }

  function handleRemoveManualMethod(draftId: string) {
    setManualMethods((prev) => prev.filter((item) => item.draftId !== draftId));
  }

  function handleSelectDeliveryFile(file: File | null) {
    setError(null);
    if (!file) {
      setDeliveryFile(null);
      return;
    }
    if (file.size > MAX_DELIVERY_FILE_BYTES) {
      setError(
        "Ukuran file produk maksimal 4 MB. Untuk file lebih besar, gunakan link eksternal pada mode Teks."
      );
      return;
    }
    setDeliveryFile(file);
  }

  const resolvedDurationMinutes =
    durationPreset === "custom"
      ? Number(customDurationMinutes)
      : Number(durationPreset);

  const activeDurationLabel = Number.isInteger(resolvedDurationMinutes) &&
    resolvedDurationMinutes >= MIN_PAYMENT_DURATION_MINUTES &&
    resolvedDurationMinutes <= MAX_PAYMENT_DURATION_MINUTES
    ? formatDurationLabel(resolvedDurationMinutes)
    : "Custom";

  async function handleSaveDefaults() {
    setError(null);
    setDefaultsNotice(null);

    if (
      !Number.isInteger(resolvedDurationMinutes) ||
      resolvedDurationMinutes < MIN_PAYMENT_DURATION_MINUTES ||
      resolvedDurationMinutes > MAX_PAYMENT_DURATION_MINUTES
    ) {
      setError(
        `Durasi pembayaran harus antara ${MIN_PAYMENT_DURATION_MINUTES} menit hingga ${MAX_PAYMENT_DURATION_MINUTES} menit (7 hari).`
      );
      return;
    }

    const numericPrice =
      price.trim() && Number.isInteger(Number(price)) && Number(price) > 0
        ? Number(price)
        : null;

    setSavingDefaults(true);
    try {
      const payload: GeneratorDefaults = {
        productName: productName.trim(),
        productType: productType.trim(),
        description: description.trim(),
        price: numericPrice,
        durationMinutes: resolvedDurationMinutes,
        tnc: tnc.trim(),
        deliveryContent: deliveryContent.trim(),
        allowedMethodIds: selectedIds,
        customManualMethods: manualMethods.map(
          ({ category, providerName, accountNumber, accountName }) => ({
            category,
            providerName,
            accountNumber,
            accountName,
          })
        ),
      };

      const res = await fetch("/api/admin/generator-defaults", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        defaults?: GeneratorDefaults | null;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || "Gagal menyimpan pengaturan default.");
        return;
      }

      onDefaultsSaved(data.defaults ?? payload);
      setDefaultsNotice(
        "Pengaturan default tersimpan. Form akan terisi otomatis saat membuka halaman ini maupun setelah membuat tautan."
      );
    } catch {
      setError("Koneksi terputus saat menyimpan pengaturan.");
    } finally {
      setSavingDefaults(false);
    }
  }

  async function handleResetDefaults() {
    if (
      !window.confirm(
        "Hapus pengaturan default generator yang tersimpan dan kosongkan form?"
      )
    ) {
      return;
    }

    setError(null);
    setDefaultsNotice(null);
    setSavingDefaults(true);
    try {
      const res = await fetch("/api/admin/generator-defaults", {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Gagal menghapus pengaturan default.");
        return;
      }

      onDefaultsSaved(null);
      setProductName("");
      setProductType("Produk Digital");
      setDescription("");
      setPrice("");
      setDurationPreset("15");
      setCustomDurationMinutes("45");
      setTnc(DEFAULT_TNC_TEXT);
      setDeliveryContent("");
      setDeliveryFile(null);
      if (deliveryFileInputRef.current) {
        deliveryFileInputRef.current.value = "";
      }
      setSelectedIds(methods.filter((m) => !m.isMaintenance).map((m) => m.id));
      setManualMethods([]);
      setDefaultsNotice("Pengaturan default telah direset.");
    } catch {
      setError("Koneksi terputus saat mereset pengaturan.");
    } finally {
      setSavingDefaults(false);
    }
  }

  async function handleGenerateLink(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setDefaultsNotice(null);
    setGenerated(null);

    if (!Number.isInteger(Number(price)) || Number(price) <= 0) {
      setError("Harga (IDR) wajib diisi dengan angka bulat lebih dari 0.");
      return;
    }

    if (
      !Number.isInteger(resolvedDurationMinutes) ||
      resolvedDurationMinutes < MIN_PAYMENT_DURATION_MINUTES ||
      resolvedDurationMinutes > MAX_PAYMENT_DURATION_MINUTES
    ) {
      setError(
        `Durasi pembayaran harus antara ${MIN_PAYMENT_DURATION_MINUTES} menit hingga ${MAX_PAYMENT_DURATION_MINUTES} menit (7 hari).`
      );
      return;
    }

    if (activeSelectedCount < 1) {
      setError(
        "Minimal 1 metode pembayaran ACTIVE (atau metode manual sekali pakai) wajib dipilih."
      );
      return;
    }

    const effectiveText =
      deliveryMode === "file" ? "" : deliveryContent.trim();
    const effectiveFile = deliveryMode === "text" ? null : deliveryFile;

    setSubmitting(true);
    try {
      const customPayload = manualMethods.map(
        ({ category, providerName, accountNumber, accountName }) => ({
          category,
          providerName,
          accountNumber,
          accountName,
        })
      );

      let res: Response;
      if (effectiveFile) {
        const fd = new FormData();
        fd.append("productName", productName);
        fd.append("productType", productType);
        fd.append("description", description);
        fd.append("price", String(Number(price)));
        fd.append("durationMinutes", String(resolvedDurationMinutes));
        fd.append("tnc", tnc);
        fd.append("deliveryContent", effectiveText);
        fd.append("allowedMethodIds", JSON.stringify(selectedIds));
        fd.append("customManualMethods", JSON.stringify(customPayload));
        fd.append("deliveryFile", effectiveFile);
        res = await fetch("/api/admin/payment-links", {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch("/api/admin/payment-links", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productName,
            productType,
            description,
            price: Number(price),
            durationMinutes: resolvedDurationMinutes,
            tnc,
            deliveryContent: effectiveText,
            allowedMethodIds: selectedIds,
            customManualMethods: customPayload,
          }),
        });
      }

      const data = (await res.json().catch(() => ({}))) as {
        link?: {
          id: string;
          token: string;
          productName: string;
          price: number;
          status: string;
          expiresAt: string;
        };
        path?: string;
        error?: string;
      };

      if (!res.ok || !data.link || !data.path) {
        setError(data.error || "Gagal membuat tautan pembayaran.");
        return;
      }

      setGenerated({
        ...data.link,
        path: data.path,
        durationLabel: formatDurationLabel(resolvedDurationMinutes),
      });

      // Preserve saved defaults so admin does not have to re-enter recurring fields
      if (savedDefaults) {
        setProductName(savedDefaults.productName);
        setProductType(savedDefaults.productType);
        setDescription(savedDefaults.description);
        setPrice(savedDefaults.price ? String(savedDefaults.price) : "");
        setTnc(savedDefaults.tnc);
        setDeliveryContent(savedDefaults.deliveryContent);
        setManualMethods(mapSavedManualsToDrafts(savedDefaults));
      } else {
        setProductName("");
        setDescription("");
        setPrice("");
        setDeliveryContent("");
        setManualMethods([]);
      }

      setDeliveryFile(null);
      if (deliveryFileInputRef.current) {
        deliveryFileInputRef.current.value = "";
      }
      onLinkCreated();
    } catch {
      setError("Koneksi terputus saat membuat tautan.");
    } finally {
      setSubmitting(false);
    }
  }

  const absoluteGeneratedUrl =
    generated && typeof window !== "undefined"
      ? `${window.location.origin}${generated.path}`
      : (generated?.path ?? "");

  return (
    <div className="stack-lg">
      {generated && (
        <section className="surface surface-pad stack-sm" aria-live="polite">
          <div className="row-between row-wrap">
            <div className="row">
              <CheckCircle2
                size={18}
                strokeWidth={2}
                style={{ color: "var(--status-approved-fg)" }}
              />
              <div>
                <h2 className="surface-title" style={{ fontSize: "var(--text-base)" }}>
                  Tautan Pembayaran Berhasil Dibuat
                </h2>
                <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                  {generated.productName || "Order Pembayaran"} ·{" "}
                  <span className="tabular">{formatIdr(generated.price)}</span> · Berlaku hingga{" "}
                  {formatDateTimeId(generated.expiresAt)}
                </p>
              </div>
            </div>
            <span className="badge badge--PENDING">
              PENDING · {generated.durationLabel}
            </span>
          </div>

          <div className="detail-box row-between row-wrap">
            <code
              className="mono"
              style={{
                fontSize: "var(--text-sm)",
                wordBreak: "break-all",
              }}
            >
              {absoluteGeneratedUrl}
            </code>
            <div className="row">
              <CopyButton value={absoluteGeneratedUrl} label="Salin Link" />
              <a
                href={generated.path}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
              >
                <span>Buka</span>
                <ExternalLink size={13} strokeWidth={2} />
              </a>
            </div>
          </div>
        </section>
      )}

      {error && (
        <div className="callout callout--error" role="alert">
          <AlertTriangle size={16} strokeWidth={2} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      {defaultsNotice && (
        <div className="callout callout--success" aria-live="polite">
          <CheckCircle2 size={16} strokeWidth={2} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{defaultsNotice}</span>
        </div>
      )}

      <form onSubmit={handleGenerateLink} className="admin-generator-grid">
        {/* Left: Product & Hidden Delivery Content */}
        <section className="surface">
          <div className="surface-header" style={{ flexWrap: "wrap" }}>
            <div>
              <h2 className="surface-title">Detail Order &amp; Konten Pengiriman</h2>
              <p className="surface-subtitle">
                Hanya Harga (IDR) yang wajib diisi — simpan pengaturan agar tidak perlu mengisi ulang.
              </p>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleSaveDefaults()}
                disabled={savingDefaults}
              >
                <Save size={13} />
                <span>
                  {savingDefaults ? "Menyimpan..." : "Simpan Pengaturan"}
                </span>
              </button>
              {savedDefaults && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void handleResetDefaults()}
                  disabled={savingDefaults}
                  title="Hapus pengaturan default tersimpan"
                >
                  <RotateCcw size={13} />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          <div className="surface-pad stack-md">
            <div className="grid-2">
              <div className="field">
                <label htmlFor="gen-product-name" className="field-label">
                  <span>Nama Produk</span>
                  <span className="field-hint">Opsional</span>
                </label>
                <input
                  id="gen-product-name"
                  className="input"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Contoh: Lisensi UI Kit Pro"
                />
              </div>

              <div className="field">
                <label htmlFor="gen-product-type" className="field-label">
                  <span>Jenis Produk</span>
                  <span className="field-hint">Opsional</span>
                </label>
                <input
                  id="gen-product-type"
                  className="input"
                  value={productType}
                  onChange={(e) => setProductType(e.target.value)}
                  placeholder="Produk Digital / Jasa / Akun"
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="gen-price" className="field-label">
                  <span>Harga (IDR) *</span>
                  {Number(price) > 0 ? (
                    <span className="field-hint mono">
                      {formatIdr(Number(price))}
                    </span>
                  ) : (
                    <span className="field-hint">Wajib diisi</span>
                  )}
                </label>
                <input
                  id="gen-price"
                  type="number"
                  min={1}
                  step={1}
                  className="input mono"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="150000"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="gen-duration" className="field-label">
                  <span>Durasi Pembayaran</span>
                  <span className="field-hint">{activeDurationLabel}</span>
                </label>
                <select
                  id="gen-duration"
                  className="select"
                  value={durationPreset}
                  onChange={(e) => setDurationPreset(e.target.value)}
                >
                  {PAYMENT_DURATION_PRESETS.map((opt) => (
                    <option key={opt.minutes} value={String(opt.minutes)}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="custom">Custom (Menit)...</option>
                </select>
              </div>
            </div>

            {durationPreset === "custom" && (
              <div className="field">
                <label htmlFor="gen-custom-duration" className="field-label">
                  <span>Durasi Custom (Menit)</span>
                  <span className="field-hint">
                    1 – {MAX_PAYMENT_DURATION_MINUTES.toLocaleString("id-ID")}{" "}
                    menit (maks. 7 hari)
                  </span>
                </label>
                <input
                  id="gen-custom-duration"
                  type="number"
                  min={MIN_PAYMENT_DURATION_MINUTES}
                  max={MAX_PAYMENT_DURATION_MINUTES}
                  step={1}
                  className="input mono"
                  value={customDurationMinutes}
                  onChange={(e) => setCustomDurationMinutes(e.target.value)}
                  placeholder="45"
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="gen-description" className="field-label">
                <span>Deskripsi Produk</span>
                <span className="field-hint">Opsional</span>
              </label>
              <textarea
                id="gen-description"
                className="textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Jelaskan detail produk atau layanan yang dibeli pelanggan..."
              />
            </div>

            <div className="field">
              <label htmlFor="gen-tnc" className="field-label">
                <span>Syarat &amp; Ketentuan (S&amp;K)</span>
                <span className="field-hint">Opsional</span>
              </label>
              <textarea
                id="gen-tnc"
                className="textarea"
                style={{ minHeight: 72 }}
                value={tnc}
                onChange={(e) => setTnc(e.target.value)}
              />
            </div>

            <div className="field">
              <div className="field-label">
                <span>Delivery Content (Terkunci Server-Side)</span>
                <span className="field-hint">Opsional · Teks/link, file privat, atau keduanya</span>
              </div>

              <div className="row-wrap" role="tablist" aria-label="Tipe Delivery Content">
                <button
                  type="button"
                  role="tab"
                  aria-selected={deliveryMode === "text"}
                  className={`btn btn-sm ${
                    deliveryMode === "text" ? "btn-primary" : "btn-secondary"
                  }`}
                  onClick={() => setDeliveryMode("text")}
                >
                  <FileText size={13} />
                  <span>Teks / Link</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deliveryMode === "file"}
                  className={`btn btn-sm ${
                    deliveryMode === "file" ? "btn-primary" : "btn-secondary"
                  }`}
                  onClick={() => setDeliveryMode("file")}
                >
                  <FileUp size={13} />
                  <span>File Privat</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={deliveryMode === "both"}
                  className={`btn btn-sm ${
                    deliveryMode === "both" ? "btn-primary" : "btn-secondary"
                  }`}
                  onClick={() => setDeliveryMode("both")}
                >
                  <Plus size={13} />
                  <span>Teks + File</span>
                </button>
              </div>

              {(deliveryMode === "file" || deliveryMode === "both") && (
                <div className="detail-box stack-xs">
                  <input
                    ref={deliveryFileInputRef}
                    id="gen-delivery-file"
                    type="file"
                    accept={DELIVERY_FILE_ACCEPT_ATTR}
                    className="sr-only"
                    onChange={(e) =>
                      handleSelectDeliveryFile(e.target.files?.[0] ?? null)
                    }
                  />

                  {deliveryFile ? (
                    <div className="row-between row-wrap">
                      <div style={{ minWidth: 0 }}>
                        <strong
                          style={{
                            fontSize: "var(--text-sm)",
                            wordBreak: "break-all",
                          }}
                        >
                          {deliveryFile.name}
                        </strong>
                        <p
                          className="mono"
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {formatFileSize(deliveryFile.size)} · Tersimpan di Private Storage
                        </p>
                      </div>
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => deliveryFileInputRef.current?.click()}
                        >
                          Ganti File
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label="Hapus file produk"
                          onClick={() => {
                            setDeliveryFile(null);
                            if (deliveryFileInputRef.current) {
                              deliveryFileInputRef.current.value = "";
                            }
                          }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="dropzone"
                      style={{ width: "100%" }}
                      onClick={() => deliveryFileInputRef.current?.click()}
                    >
                      <div className="stack-xs" style={{ alignItems: "center" }}>
                        <FileUp
                          size={20}
                          strokeWidth={1.8}
                          style={{ color: "var(--text-muted)" }}
                        />
                        <strong style={{ fontSize: "var(--text-sm)" }}>
                          Pilih File Produk Digital (Maks 4 MB)
                        </strong>
                        <span
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--text-muted)",
                          }}
                        >
                          PDF, ZIP, RAR, 7Z, DOCX, XLSX, PPTX, JPG, PNG, WebP, TXT, CSV, JSON, MD, MP3, WAV
                        </span>
                      </div>
                    </button>
                  )}
                </div>
              )}

              {(deliveryMode === "text" || deliveryMode === "both") && (
                <textarea
                  id="gen-delivery"
                  className="textarea mono"
                  style={{ minHeight: 110 }}
                  value={deliveryContent}
                  onChange={(e) => setDeliveryContent(e.target.value)}
                  placeholder={
                    deliveryMode === "both"
                      ? "Opsional: catatan tambahan, password arsip, atau license key..."
                      : "Opsional: link unduhan, license key, atau instruksi pengiriman..."
                  }
                />
              )}
            </div>
          </div>
        </section>

        {/* Right: Inline Payment Control + Custom Manual Methods */}
        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">Kontrol Pembayaran Inline</h2>
              <p className="surface-subtitle">
                Pilih metode untuk order ini &amp; toggle maintenance secara live.
              </p>
            </div>
            <span
              className={`badge ${
                activeSelectedCount >= 1 ? "badge--APPROVED" : "badge--REJECTED"
              }`}
            >
              {activeSelectedCount} Aktif
            </span>
          </div>

          <div className="surface-pad stack-md">
            <div className="stack-xs">
              <span className="field-label">Master Metode Pembayaran</span>
              {methods.length === 0 ? (
                <div className="detail-box">
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                    Belum ada master metode pembayaran. Tambahkan di tab{" "}
                    <strong>Metode Pembayaran</strong> atau gunakan metode manual di bawah.
                  </p>
                </div>
              ) : (
                <div className="stack-xs">
                  {methods.map((method) => {
                    const checked = selectedIds.includes(method.id);
                    const isBusy = togglingId === method.id;
                    return (
                      <div key={method.id} className="detail-box stack-xs">
                        <div className="row-between">
                          <label
                            className="row"
                            style={{ cursor: "pointer", flex: 1, minWidth: 0 }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMethodSelection(method.id)}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div className="row-wrap">
                                <strong style={{ fontSize: "var(--text-sm)" }}>
                                  {method.providerName}
                                </strong>
                                <span className="badge badge--neutral">
                                  {method.category}
                                </span>
                                <span
                                  className={`badge ${
                                    method.isMaintenance
                                      ? "badge--PENDING"
                                      : "badge--APPROVED"
                                  }`}
                                >
                                  {method.isMaintenance ? "MAINTENANCE" : "ACTIVE"}
                                </span>
                              </div>
                              {method.accountNumber && (
                                <p
                                  className="mono"
                                  style={{
                                    fontSize: "var(--text-xs)",
                                    color: "var(--text-secondary)",
                                    marginTop: 2,
                                  }}
                                >
                                  {method.accountNumber} · {method.accountName}
                                </p>
                              )}
                            </div>
                          </label>

                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isBusy}
                            onClick={() => handleInlineToggleMaintenance(method)}
                            title="Toggle live maintenance di DB"
                          >
                            <Wrench size={13} strokeWidth={2} />
                            <span>
                              {isBusy
                                ? "..."
                                : method.isMaintenance
                                  ? "Aktifkan"
                                  : "Maintenance"}
                            </span>
                          </button>
                        </div>

                        <input
                          type="text"
                          className="input"
                          style={{ padding: "6px 10px", fontSize: "var(--text-xs)" }}
                          placeholder="Catatan maintenance (opsional, tampil ke pelanggan saat terkunci)"
                          value={
                            maintenanceNoteDrafts[method.id] ??
                            method.maintenanceNote ??
                            ""
                          }
                          onChange={(e) =>
                            setMaintenanceNoteDrafts((prev) => ({
                              ...prev,
                              [method.id]: e.target.value,
                            }))
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <hr className="divider" />

            {/* One-time Custom Manual Methods */}
            <div className="stack-sm">
              <div className="field-label">
                <span>Metode Manual Sekali Pakai (Opsional)</span>
                <span className="field-hint">Hanya untuk order ini</span>
              </div>

              {manualMethods.length > 0 && (
                <div className="stack-xs">
                  {manualMethods.map((m) => (
                    <div key={m.draftId} className="detail-box row-between">
                      <div>
                        <div className="row-wrap">
                          <strong style={{ fontSize: "var(--text-sm)" }}>
                            {m.providerName}
                          </strong>
                          <span className="badge badge--neutral">{m.category}</span>
                          <span className="badge badge--APPROVED">MANUAL ACTIVE</span>
                        </div>
                        <p
                          className="mono"
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--text-secondary)",
                            marginTop: 2,
                          }}
                        >
                          {m.accountNumber} · a.n. {m.accountName}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => handleRemoveManualMethod(m.draftId)}
                        aria-label="Hapus metode manual"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid-2">
                <select
                  className="select"
                  value={manualCategory}
                  onChange={(e) =>
                    setManualCategory(e.target.value as "BANK" | "EWALLET")
                  }
                >
                  <option value="BANK">BANK</option>
                  <option value="EWALLET">E-WALLET</option>
                </select>
                <input
                  className="input"
                  placeholder="Nama Bank / E-Wallet"
                  value={manualProvider}
                  onChange={(e) => setManualProvider(e.target.value)}
                />
              </div>
              <div className="grid-2">
                <input
                  className="input mono"
                  placeholder="Nomor Rekening / HP"
                  value={manualNumber}
                  onChange={(e) => setManualNumber(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Nama Pemilik"
                  value={manualAccountName}
                  onChange={(e) => setManualAccountName(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleAddManualMethod}
              >
                <Plus size={14} />
                <span>Tambah Metode Manual</span>
              </button>
            </div>

            <hr className="divider" />

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-full"
              disabled={submitting || activeSelectedCount < 1}
            >
              <Link2 size={16} strokeWidth={2} />
              <span>
                {submitting
                  ? "Membuat Tautan..."
                  : `Generate Payment Link (${activeDurationLabel})`}
              </span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
