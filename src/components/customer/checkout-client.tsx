"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Lock,
  ShieldCheck,
  Upload,
  Wrench,
  XCircle,
} from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { SiteFooter } from "@/components/site-footer";
import {
  formatCountdown,
  formatDateTimeId,
  formatFileSize,
  formatIdr,
} from "@/lib/format";
import type { PublicStoreSettings } from "@/config/themes";
import type { PaymentLinkStatus } from "@/db/schema";
import type {
  CustomerPaymentLinkPayload,
  CustomerResolvedMethod,
} from "@/lib/payment-resolution";

const POLL_INTERVAL_MS = 6000;
const MAX_CLIENT_BYTES = 3 * 1024 * 1024;

const CUSTOMER_STATUS_LABELS: Record<PaymentLinkStatus, string> = {
  PENDING: "Menunggu Bayar",
  VERIFYING: "Sedang Dicek",
  APPROVED: "Lunas",
  REJECTED: "Ditolak",
  EXPIRED: "Waktu Habis",
};

export function CustomerCheckoutClient({
  initialPayload,
  storeSettings,
}: {
  initialPayload: CustomerPaymentLinkPayload;
  storeSettings: PublicStoreSettings;
}) {
  const [data, setData] = useState<CustomerPaymentLinkPayload>(initialPayload);

  // Sync clock offset against authoritative serverTime
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(
    () => new Date(initialPayload.serverTime).getTime() - Date.now()
  );
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(
      0,
      new Date(initialPayload.expiresAt).getTime() -
        new Date(initialPayload.serverTime).getTime()
    )
  );

  const firstActiveMethod = useMemo(
    () => data.methods.find((m) => m.selectable) ?? null,
    [data.methods]
  );

  const [selectedMethodId, setSelectedMethodId] = useState<string | null>(
    () => firstActiveMethod?.id ?? null
  );

  const [proofFile, setProofFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [senderNote, setSenderNote] = useState("");
  const [buyerNote, setBuyerNote] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedMethod: CustomerResolvedMethod | null = useMemo(() => {
    if (!selectedMethodId) return null;
    return data.methods.find((m) => m.id === selectedMethodId) ?? null;
  }, [data.methods, selectedMethodId]);

  // If the currently selected method flips to MAINTENANCE live, deselect it
  useEffect(() => {
    if (selectedMethod && !selectedMethod.selectable) {
      const fallback = data.methods.find((m) => m.selectable);
      setSelectedMethodId(fallback?.id ?? null);
    } else if (!selectedMethod && firstActiveMethod) {
      setSelectedMethodId(firstActiveMethod.id);
    }
  }, [selectedMethod, data.methods, firstActiveMethod]);

  // Manage local preview object URL cleanly
  useEffect(() => {
    if (!proofFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(proofFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [proofFile]);

  const pollStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/pay/${data.token}/status`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const fresh = (await res.json()) as CustomerPaymentLinkPayload;
      setData(fresh);
      const serverMs = new Date(fresh.serverTime).getTime();
      setClockOffsetMs(serverMs - Date.now());
      setRemainingMs(
        Math.max(0, new Date(fresh.expiresAt).getTime() - serverMs)
      );
    } catch {
      // Transient network hiccup; retry on next tick
    }
  }, [data.token]);

  // Lightweight live polling for maintenance updates & admin approval/rejection
  useEffect(() => {
    if (data.status === "APPROVED" || data.status === "EXPIRED") {
      return;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pollStatus();
      }
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [data.status, pollStatus]);

  // Authoritative server-synced countdown display
  useEffect(() => {
    if (!data.canUploadProof) {
      setRemainingMs(0);
      return;
    }

    const expiresMs = new Date(data.expiresAt).getTime();
    const tick = () => {
      const estimatedServerNow = Date.now() + clockOffsetMs;
      const diff = Math.max(0, expiresMs - estimatedServerNow);
      setRemainingMs(diff);
      if (diff === 0) {
        // Trigger authoritative server expiry check immediately
        void pollStatus();
      }
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [data.canUploadProof, data.expiresAt, clockOffsetMs, pollStatus]);

  function handleSelectFile(file: File | null) {
    setUploadError(null);
    if (!file) {
      setProofFile(null);
      return;
    }
    if (file.size > MAX_CLIENT_BYTES) {
      setUploadError("Ukuran file maksimal 3 MB.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Hanya format JPG, PNG, atau WebP yang diperbolehkan.");
      return;
    }
    setProofFile(file);
  }

  async function handleSubmitProof(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUploadError(null);

    if (!selectedMethod || !selectedMethod.selectable) {
      setUploadError("Pilih metode pembayaran yang aktif terlebih dahulu.");
      return;
    }

    if (!proofFile) {
      setUploadError("Unggah foto atau tangkapan layar bukti transfer Anda.");
      return;
    }

    const trimmedContact = senderNote.trim();
    if (!trimmedContact) {
      setUploadError("No. WhatsApp atau Email pembeli wajib diisi.");
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("selectedMethodId", selectedMethod.id);
      fd.append("senderNote", trimmedContact);
      if (buyerNote.trim()) {
        fd.append("buyerNote", buyerNote.trim());
      }
      fd.append("proofImage", proofFile);

      const res = await fetch(`/api/pay/${data.token}/proof`, {
        method: "POST",
        body: fd,
      });

      const body = (await res.json().catch(() => ({}))) as { error?: string };

      if (!res.ok) {
        setUploadError(body.error || "Gagal mengunggah bukti transfer.");
        await pollStatus();
        return;
      }

      setProofFile(null);
      setSenderNote("");
      setBuyerNote("");
      await pollStatus();
    } catch {
      setUploadError("Koneksi terputus. Silakan coba unggah kembali.");
    } finally {
      setUploading(false);
    }
  }

  const activeMethodsCount = data.methods.filter((m) => m.selectable).length;

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-inner topbar-inner--checkout">
          <div className="brand-block">
            <span className="brand-name">{storeSettings.storeName}</span>
            {storeSettings.storeTagline && (
              <span className="brand-tagline">{storeSettings.storeTagline}</span>
            )}
          </div>

          <div className="topbar-actions">
            {data.canUploadProof && (
              <div className="countdown-pill" aria-live="off">
                <Clock size={14} strokeWidth={2} />
                <span>{formatCountdown(remainingMs)}</span>
              </div>
            )}
            <span className={`badge badge--${data.status}`}>
              {CUSTOMER_STATUS_LABELS[data.status]}
            </span>
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="main-container main-container--checkout">
        {/* APPROVED */}
        {data.status === "APPROVED" && (
          <section className="surface surface-pad stack-lg">
            <div className="row-between row-wrap">
              <div className="row">
                <CheckCircle2
                  size={24}
                  strokeWidth={2}
                  style={{ color: "var(--status-approved-fg)", flexShrink: 0 }}
                />
                <div>
                  <h1 style={{ fontSize: "var(--text-xl)" }}>
                    {data.deliveryFile || data.deliveryContent
                      ? "Pembayaran Diterima"
                      : "Pembayaran Lunas"}
                  </h1>
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                    {data.productName || "Pesanan Anda"} ·{" "}
                    <span className="tabular">{formatIdr(data.price)}</span>
                  </p>
                </div>
              </div>
              <span className="badge badge--APPROVED">Lunas</span>
            </div>

            {data.deliveryFile && (
              <div className="detail-box row-between row-wrap">
                <div className="row" style={{ minWidth: 0 }}>
                  <FileText
                    size={20}
                    strokeWidth={1.9}
                    style={{ color: "var(--accent)", flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <strong
                      style={{
                        fontSize: "var(--text-sm)",
                        wordBreak: "break-all",
                      }}
                    >
                      {data.deliveryFile.fileName}
                    </strong>
                    <p
                      className="mono"
                      style={{
                        fontSize: "var(--text-xs)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {formatFileSize(data.deliveryFile.size)} · Siap diunduh
                    </p>
                  </div>
                </div>
                <a
                  href={data.deliveryFile.downloadUrl}
                  className="btn btn-primary"
                >
                  <Download size={15} />
                  <span>Unduh File</span>
                </a>
              </div>
            )}

            {data.deliveryContent && (
              <div className="stack-xs">
                <div className="row-between row-wrap">
                  <strong style={{ fontSize: "var(--text-sm)" }}>
                    Detail Pesanan Anda
                  </strong>
                  <CopyButton
                    value={data.deliveryContent}
                    label="Salin"
                    variant="primary"
                  />
                </div>
                <div className="delivery-box">{data.deliveryContent}</div>
              </div>
            )}

            {!data.deliveryFile && !data.deliveryContent && (
              <div className="callout callout--success">
                <span>
                  Terima kasih, pembayaran Anda sudah kami terima dan pesanan
                  sedang disiapkan.
                </span>
              </div>
            )}

            <hr className="divider" />

            <div className="row-between row-wrap">
              <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                {data.deliveryFile || data.deliveryContent
                  ? "Jangan lupa simpan berkas atau catatan di atas sebelum menutup halaman ini."
                  : "Terima kasih telah berbelanja bersama kami."}
              </span>
              {storeSettings.supportContact && (
                <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                  Bantuan: <strong>{storeSettings.supportContact}</strong>
                </span>
              )}
            </div>
          </section>
        )}

        {/* VERIFYING */}
        {data.status === "VERIFYING" && (
          <section className="surface surface-pad stack-md">
            <div className="row-between row-wrap">
              <div className="row">
                <ShieldCheck
                  size={24}
                  strokeWidth={2}
                  style={{ color: "var(--status-verifying-fg)", flexShrink: 0 }}
                />
                <div>
                  <h1 style={{ fontSize: "var(--text-xl)" }}>
                    Bukti Transfer Sudah Kami Terima
                  </h1>
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                    Mohon tunggu sebentar, pembayaran Anda sedang kami periksa.
                    Halaman ini akan diperbarui otomatis begitu selesai.
                  </p>
                </div>
              </div>
              <span className="badge badge--VERIFYING">Sedang Dicek</span>
            </div>

            <div className="detail-box stack-xs">
              {data.productName && (
                <div className="row-between">
                  <span style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                    Pesanan
                  </span>
                  <strong style={{ fontSize: "var(--text-sm)" }}>
                    {data.productName}
                  </strong>
                </div>
              )}
              <div className="row-between">
                <span style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                  Nominal
                </span>
                <strong className="mono" style={{ fontSize: "var(--text-sm)" }}>
                  {formatIdr(data.price)}
                </strong>
              </div>
              {data.latestProofSummary && (
                <>
                  <div className="row-between">
                    <span style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                      Metode Pembayaran
                    </span>
                    <strong style={{ fontSize: "var(--text-sm)" }}>
                      {data.latestProofSummary.providerName}
                    </strong>
                  </div>
                  <div className="row-between">
                    <span style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                      Dikirim Pada
                    </span>
                    <span style={{ fontSize: "var(--text-sm)" }}>
                      {formatDateTimeId(data.latestProofSummary.uploadedAt)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {storeSettings.supportContact && (
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                Ada pertanyaan? Hubungi{" "}
                <strong>{storeSettings.supportContact}</strong>
              </p>
            )}
          </section>
        )}

        {/* EXPIRED */}
        {data.status === "EXPIRED" && (
          <section className="surface surface-pad stack-md">
            <div className="row-between row-wrap">
              <div className="row">
                <Clock
                  size={24}
                  strokeWidth={2}
                  style={{ color: "var(--status-expired-fg)", flexShrink: 0 }}
                />
                <div>
                  <h1 style={{ fontSize: "var(--text-xl)" }}>
                    Batas Waktu Pembayaran Berakhir
                  </h1>
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                    Waktu pembayaran untuk pesanan ini sudah lewat. Mohon jangan
                    melakukan transfer dulu sebelum meminta tautan baru dari
                    penjual.
                  </p>
                </div>
              </div>
              <span className="badge badge--EXPIRED">Waktu Habis</span>
            </div>

            <div className="detail-box row-between row-wrap">
              <div>
                <strong>{data.productName || "Pesanan"}</strong>
                <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                  Nominal: <span className="mono">{formatIdr(data.price)}</span>
                </p>
              </div>
              {storeSettings.supportContact && (
                <span style={{ fontSize: "var(--text-sm)" }}>
                  Hubungi Penjual: <strong>{storeSettings.supportContact}</strong>
                </span>
              )}
            </div>
          </section>
        )}

        {/* REJECTED (without re-upload permission) */}
        {data.status === "REJECTED" && !data.canUploadProof && (
          <section className="surface surface-pad stack-md">
            <div className="row-between row-wrap">
              <div className="row">
                <XCircle
                  size={24}
                  strokeWidth={2}
                  style={{ color: "var(--status-rejected-fg)", flexShrink: 0 }}
                />
                <div>
                  <h1 style={{ fontSize: "var(--text-xl)" }}>
                    Pembayaran Belum Dapat Dikonfirmasi
                  </h1>
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                    Bukti transfer yang dikirim belum sesuai dengan data pesanan.
                  </p>
                </div>
              </div>
              <span className="badge badge--REJECTED">Ditolak</span>
            </div>

            {data.latestProofSummary?.adminNote && (
              <div className="callout callout--error">
                <div>
                  <strong>Catatan Penjual:</strong>
                  <p style={{ marginTop: 4 }}>
                    {data.latestProofSummary.adminNote}
                  </p>
                </div>
              </div>
            )}

            {storeSettings.supportContact && (
              <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                Silakan hubungi <strong>{storeSettings.supportContact}</strong>{" "}
                jika Anda merasa sudah mentransfer dengan benar.
              </p>
            )}
          </section>
        )}

        {/* PENDING (or REJECTED with active re-upload window) */}
        {data.canUploadProof && (
          <div className="stack-md">
            {data.status === "REJECTED" && (
              <div className="callout callout--warning" role="alert">
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>
                    Bukti sebelumnya belum bisa kami terima. Silakan unggah
                    ulang bukti transfer yang jelas sebelum waktu habis.
                  </strong>
                  {data.latestProofSummary?.adminNote && (
                    <p style={{ marginTop: 4 }}>
                      {data.latestProofSummary.adminNote}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="checkout-grid">
              {/* Left Column: Order Summary & Terms */}
              <section className="surface surface-pad stack-md">
                <div className="stack-xs">
                  {data.productType && (
                    <span className="badge badge--neutral" style={{ alignSelf: "flex-start" }}>
                      {data.productType}
                    </span>
                  )}
                  <h1 style={{ fontSize: "var(--text-xl)" }}>
                    {data.productName || "Rincian Pembayaran"}
                  </h1>
                  {data.description && (
                    <p
                      style={{
                        fontSize: "var(--text-sm)",
                        color: "var(--text-secondary)",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {data.description}
                    </p>
                  )}
                </div>

                <hr className="divider" />

                <div className="detail-box stack-xs">
                  <span
                    style={{
                      fontSize: "var(--text-xs)",
                      color: "var(--text-muted)",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                    }}
                  >
                    Total Pembayaran
                  </span>
                  <div className="row-between row-wrap">
                    <span className="price-display">
                      {formatIdr(data.price)}
                    </span>
                    <CopyButton
                      value={String(data.price)}
                      label="Salin Nominal"
                    />
                  </div>
                  <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                    Mohon transfer sesuai nominal di atas agar pengecekan lebih cepat.
                  </p>
                </div>

                {data.tnc && (
                  <div className="stack-xs">
                    <strong style={{ fontSize: "var(--text-sm)" }}>
                      Syarat &amp; Ketentuan
                    </strong>
                    <p
                      style={{
                        fontSize: "var(--text-xs)",
                        color: "var(--text-secondary)",
                        whiteSpace: "pre-wrap",
                        lineHeight: 1.6,
                      }}
                    >
                      {data.tnc}
                    </p>
                  </div>
                )}

                <div
                  className="row"
                  style={{
                    fontSize: "var(--text-xs)",
                    color: "var(--text-muted)",
                  }}
                >
                  <Lock size={13} />
                  <span>
                    Pesanan Anda langsung tersedia di halaman ini setelah
                    pembayaran terkonfirmasi.
                  </span>
                </div>
              </section>

              {/* Right Column: Payment Methods + Proof Upload */}
              <section className="surface surface-pad stack-md">
                <div className="stack-xs">
                  <h2 className="surface-title">1. Pilih Metode Pembayaran</h2>
                  <p className="surface-subtitle">
                    Pilih metode yang paling nyaman untuk Anda.
                  </p>
                </div>

                {activeMethodsCount === 0 && (
                  <div className="callout callout--warning">
                    <Wrench size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      Seluruh metode pembayaran sedang mengalami gangguan
                      sementara. Mohon tunggu sebentar atau hubungi penjual.
                    </span>
                  </div>
                )}

                <div className="method-list" role="radiogroup" aria-label="Metode Pembayaran">
                  {data.methods.map((method) => {
                    const isSelected = selectedMethod?.id === method.id;
                    if (method.isMaintenance) {
                      return (
                        <div
                          key={method.id}
                          className="method-option"
                          data-maintenance="true"
                          aria-disabled="true"
                        >
                          <div className="stack-xs" style={{ gap: 2 }}>
                            <div className="row-wrap">
                              <strong style={{ fontSize: "var(--text-sm)" }}>
                                {method.providerName}
                              </strong>
                              <span className="badge badge--neutral">
                                {method.category}
                              </span>
                            </div>
                            <span
                              style={{
                                fontSize: "var(--text-xs)",
                                color: "var(--status-pending-fg)",
                              }}
                            >
                              {method.maintenanceNote}
                            </span>
                          </div>
                          <span className="badge badge--PENDING">
                            <Wrench size={11} />
                            <span>Tidak Tersedia</span>
                          </span>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={method.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className="method-option"
                        data-selected={isSelected}
                        onClick={() => {
                          setSelectedMethodId(method.id);
                          setUploadError(null);
                        }}
                      >
                        <div>
                          <div className="row-wrap">
                            <strong style={{ fontSize: "var(--text-sm)" }}>
                              {method.providerName}
                            </strong>
                            <span className="badge badge--neutral">
                              {method.category}
                            </span>
                          </div>
                          {method.accountName && (
                            <span
                              style={{
                                fontSize: "var(--text-xs)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              a.n. {method.accountName}
                            </span>
                          )}
                        </div>
                        <span className="badge badge--APPROVED">Tersedia</span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Method Transfer Instructions */}
                {selectedMethod && selectedMethod.selectable && (
                  <div className="detail-box stack-sm">
                    <div className="row-between">
                      <strong style={{ fontSize: "var(--text-sm)" }}>
                        Tujuan {selectedMethod.providerName}
                      </strong>
                      <span className="badge badge--neutral">
                        {selectedMethod.category}
                      </span>
                    </div>

                    {selectedMethod.category === "QRIS" ? (
                      <div className="stack-xs" style={{ alignItems: "center" }}>
                        {selectedMethod.qrisSignedUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={selectedMethod.qrisSignedUrl}
                            alt={`QRIS ${selectedMethod.providerName}`}
                            className="qris-frame"
                          />
                        ) : (
                          <p style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                            Memuat kode QRIS...
                          </p>
                        )}
                        {selectedMethod.accountName && (
                          <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                            Merchant: <strong>{selectedMethod.accountName}</strong>
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="stack-xs">
                        <div className="row-between row-wrap">
                          <div>
                            <span
                              style={{
                                fontSize: "var(--text-xs)",
                                color: "var(--text-muted)",
                              }}
                            >
                              Nomor Rekening / Akun
                            </span>
                            <p
                              className="mono"
                              style={{
                                fontSize: "var(--text-lg)",
                                fontWeight: 700,
                              }}
                            >
                              {selectedMethod.accountNumber}
                            </p>
                          </div>
                          {selectedMethod.accountNumber && (
                            <CopyButton
                              value={selectedMethod.accountNumber}
                              label="Salin Nomor"
                            />
                          )}
                        </div>
                        {selectedMethod.accountName && (
                          <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                            Atas nama: <strong>{selectedMethod.accountName}</strong>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <hr className="divider" />

                {/* Step 2: Upload Proof */}
                <form onSubmit={handleSubmitProof} className="stack-md">
                  <div className="stack-xs">
                    <h2 className="surface-title">2. Unggah Bukti Transfer</h2>
                    <p className="surface-subtitle">
                      Unggah foto atau tangkapan layar struk transfer (JPG, PNG,
                      atau WebP, maks. 3 MB).
                    </p>
                  </div>

                  {uploadError && (
                    <div className="callout callout--error" role="alert">
                      <span>{uploadError}</span>
                    </div>
                  )}

                  <div
                    className="dropzone"
                    data-dragging={dragging}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      handleSelectFile(e.dataTransfer.files?.[0] ?? null);
                    }}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) =>
                        handleSelectFile(e.target.files?.[0] ?? null)
                      }
                    />

                    {previewUrl ? (
                      <div className="stack-sm" style={{ alignItems: "center" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={previewUrl}
                          alt="Pratinjau bukti transfer"
                          className="proof-preview-frame"
                          style={{ maxHeight: 220 }}
                        />
                        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                          {proofFile?.name} — klik untuk mengganti gambar
                        </span>
                      </div>
                    ) : (
                      <div className="stack-xs" style={{ alignItems: "center" }}>
                        <Upload
                          size={22}
                          strokeWidth={1.8}
                          style={{ color: "var(--text-muted)" }}
                        />
                        <strong style={{ fontSize: "var(--text-sm)" }}>
                          Pilih atau seret bukti transfer ke sini
                        </strong>
                        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                          JPG, PNG, atau WebP · Maks. 3 MB
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="field">
                    <label htmlFor="sender-note" className="field-label">
                      <span>No. WhatsApp / Email Pembeli *</span>
                      <span className="field-hint">Wajib diisi</span>
                    </label>
                    <input
                      id="sender-note"
                      className="input"
                      value={senderNote}
                      onChange={(e) => setSenderNote(e.target.value)}
                      placeholder="Contoh: 0812-3456-7890 atau nama@email.com"
                      maxLength={200}
                      required
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="buyer-note" className="field-label">
                      <span>Catatan Pembeli</span>
                      <span className="field-hint">Opsional</span>
                    </label>
                    <textarea
                      id="buyer-note"
                      className="textarea"
                      style={{ minHeight: 72 }}
                      value={buyerNote}
                      onChange={(e) => setBuyerNote(e.target.value)}
                      placeholder="Contoh: Nama pemilik rekening pengirim atau catatan tambahan untuk penjual"
                      maxLength={500}
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-lg btn-full"
                    disabled={
                      uploading ||
                      !proofFile ||
                      !senderNote.trim() ||
                      !selectedMethod ||
                      !selectedMethod.selectable
                    }
                  >
                    <Upload size={16} />
                    <span>
                      {uploading
                        ? "Mengirim Bukti..."
                        : "Kirim Bukti Pembayaran"}
                    </span>
                  </button>
                </form>
              </section>
            </div>
          </div>
        )}
      </main>

      <SiteFooter storeName={storeSettings.storeName} variant="checkout" />
    </div>
  );
}
