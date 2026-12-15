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
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import {
  formatDateTimeId,
  formatFileSize,
  formatIdr,
} from "@/lib/format";
import {
  DELIVERY_FILE_ACCEPT_ATTR,
  MAX_DELIVERY_FILE_BYTES,
} from "@/lib/delivery-validation";
import type { AdminPaymentMethodDTO } from "./types";

type DeliveryMode = "text" | "file" | "both";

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
}

export function GeneratorPanel({
  methods,
  onMethodUpdated,
  onLinkCreated,
}: {
  methods: AdminPaymentMethodDTO[];
  onMethodUpdated: (updated: AdminPaymentMethodDTO) => void;
  onLinkCreated: () => void;
}) {
  const [productName, setProductName] = useState("");
  const [productType, setProductType] = useState("Produk Digital");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [tnc, setTnc] = useState(
    "Pembayaran bersifat final setelah konten digital berhasil dibuka. Pastikan nominal transfer sesuai."
  );
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("text");
  const [deliveryContent, setDeliveryContent] = useState("");
  const [deliveryFile, setDeliveryFile] = useState<File | null>(null);
  const deliveryFileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    methods.filter((m) => !m.isMaintenance).map((m) => m.id)
  );
  const [manualMethods, setManualMethods] = useState<ManualMethodDraft[]>([]);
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
      manualProvider.trim().length < 2 ||
      manualNumber.trim().length < 3 ||
      manualAccountName.trim().length < 2
    ) {
      setError(
        "Lengkapi nama bank/e-wallet, nomor rekening, dan nama pemilik untuk metode manual."
      );
      return;
    }

    setManualMethods((prev) => [
      ...prev,
      {
        draftId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        category: manualCategory,
        providerName: manualProvider.trim(),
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

  async function handleGenerateLink(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setGenerated(null);

    if (activeSelectedCount < 1) {
      setError(
        "Minimal 1 metode pembayaran ACTIVE (atau metode manual sekali pakai) wajib dipilih."
      );
      return;
    }

    const effectiveText =
      deliveryMode === "file" ? "" : deliveryContent.trim();
    const effectiveFile = deliveryMode === "text" ? null : deliveryFile;

    if (deliveryMode === "text" && !effectiveText) {
      setError("Isi Delivery Content berupa teks/link terlebih dahulu.");
      return;
    }
    if (deliveryMode === "file" && !effectiveFile) {
      setError("Unggah file produk privat terlebih dahulu.");
      return;
    }
    if (deliveryMode === "both" && !effectiveText && !effectiveFile) {
      setError("Isi teks/link atau unggah file produk privat terlebih dahulu.");
      return;
    }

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
      });

      setProductName("");
      setDescription("");
      setPrice("");
      setDeliveryContent("");
      setDeliveryFile(null);
      if (deliveryFileInputRef.current) {
        deliveryFileInputRef.current.value = "";
      }
      setManualMethods([]);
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
                  {generated.productName} ·{" "}
                  <span className="tabular">{formatIdr(generated.price)}</span> · Berlaku hingga{" "}
                  {formatDateTimeId(generated.expiresAt)}
                </p>
              </div>
            </div>
            <span className="badge badge--PENDING">PENDING · 15m</span>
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

      <form onSubmit={handleGenerateLink} className="admin-generator-grid">
        {/* Left: Product & Hidden Delivery Content */}
        <section className="surface">
          <div className="surface-header">
            <div>
              <h2 className="surface-title">Detail Order &amp; Konten Pengiriman</h2>
              <p className="surface-subtitle">
                Delivery content terkunci ketat di server hingga status APPROVED.
              </p>
            </div>
          </div>

          <div className="surface-pad stack-md">
            <div className="grid-2">
              <div className="field">
                <label htmlFor="gen-product-name" className="field-label">
                  Nama Produk
                </label>
                <input
                  id="gen-product-name"
                  className="input"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Contoh: Lisensi UI Kit Pro"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="gen-product-type" className="field-label">
                  Jenis Produk
                </label>
                <input
                  id="gen-product-type"
                  className="input"
                  value={productType}
                  onChange={(e) => setProductType(e.target.value)}
                  placeholder="Produk Digital / Jasa / Akun"
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="gen-price" className="field-label">
                <span>Harga (IDR)</span>
                {Number(price) > 0 && (
                  <span className="field-hint mono">
                    {formatIdr(Number(price))}
                  </span>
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
              <label htmlFor="gen-description" className="field-label">
                Deskripsi Produk
              </label>
              <textarea
                id="gen-description"
                className="textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Jelaskan detail produk atau layanan yang dibeli pelanggan..."
                required
              />
            </div>

            <div className="field">
              <label htmlFor="gen-tnc" className="field-label">
                Syarat &amp; Ketentuan (S&amp;K)
              </label>
              <textarea
                id="gen-tnc"
                className="textarea"
                style={{ minHeight: 72 }}
                value={tnc}
                onChange={(e) => setTnc(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <div className="field-label">
                <span>Delivery Content (Terkunci Server-Side)</span>
                <span className="field-hint">Teks/link, file privat, atau keduanya</span>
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
                      : "https://drive.example.com/file-terkunci\nLicense Key: XXXX-YYYY-ZZZZ"
                  }
                  required={deliveryMode === "text"}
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
                  : "Generate Temporary Payment Link (+15m)"}
              </span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
