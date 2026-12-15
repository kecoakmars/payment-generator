"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  ImageIcon,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import {
  formatDateTimeId,
  formatFileSize,
  formatIdr,
} from "@/lib/format";
import {
  canDeleteFromStatus,
  VALID_STATUS_FILTERS,
  type StatusFilter,
} from "@/lib/state-machine";
import type { AdminPaymentLinkDTO } from "./types";

export function QueuePanel({ refreshSignal }: { refreshSignal: number }) {
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [links, setLinks] = useState<AdminPaymentLinkDTO[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // On-demand Signed URL cache keyed by proofId
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loadingProofId, setLoadingProofId] = useState<string | null>(null);

  // Reject controls
  const [rejectNote, setRejectNote] = useState("");
  const [allowReupload, setAllowReupload] = useState(true);

  const loadQueue = useCallback(async (activeFilter: StatusFilter) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/payment-links?status=${activeFilter}`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        links?: AdminPaymentLinkDTO[];
        error?: string;
      };
      if (!res.ok || !data.links) {
        setError(data.error || "Gagal memuat antrean verifikasi.");
        return;
      }
      setLinks(data.links);
      setSelectedId((prev) => {
        if (prev && data.links?.some((item) => item.id === prev)) {
          return prev;
        }
        return data.links?.[0]?.id ?? null;
      });
    } catch {
      setError("Koneksi terputus saat memuat antrean.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue(filter);
  }, [filter, refreshSignal, loadQueue]);

  const selectedLink = useMemo(
    () => links.find((l) => l.id === selectedId) ?? null,
    [links, selectedId]
  );

  const latestProof = selectedLink?.proofs[0] ?? null;

  const fetchSignedProofUrl = useCallback(async (proofId: string) => {
    setLoadingProofId(proofId);
    try {
      const res = await fetch(`/api/admin/proofs/${proofId}/signed-url`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        signedUrl?: string;
      };
      if (res.ok && data.signedUrl) {
        setSignedUrls((prev) => ({
          ...prev,
          [proofId]: data.signedUrl as string,
        }));
      }
    } finally {
      setLoadingProofId((curr) => (curr === proofId ? null : curr));
    }
  }, []);

  // Automatically fetch short-lived Signed URL on demand when selecting a link with a proof
  useEffect(() => {
    if (latestProof && !signedUrls[latestProof.id]) {
      void fetchSignedProofUrl(latestProof.id);
    }
  }, [latestProof, signedUrls, fetchSignedProofUrl]);

  async function handleApprove(linkId: string) {
    setActionBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/payment-links/${linkId}/approve`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Gagal menyetujui pembayaran.");
        return;
      }
      setActionNotice(
        "Pembayaran disetujui (APPROVED). Konten produk kini terbuka untuk pelanggan."
      );
      await loadQueue(filter);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReject(linkId: string) {
    setActionBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/payment-links/${linkId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminNote: rejectNote.trim(),
          allowReupload,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Gagal menolak pembayaran.");
        return;
      }
      setRejectNote("");
      setActionNotice(
        allowReupload
          ? "Pembayaran ditolak (REJECTED). Pelanggan diberi jendela +15 menit untuk unggah ulang."
          : "Pembayaran ditolak (REJECTED)."
      );
      await loadQueue(filter);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleExtend(linkId: string) {
    setActionBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/payment-links/${linkId}/extend`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Gagal memperpanjang masa berlaku tautan.");
        return;
      }
      setActionNotice(
        "Masa berlaku tautan diperpanjang +15 menit dan dikembalikan ke PENDING."
      );
      await loadQueue(filter);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteOne(link: AdminPaymentLinkDTO) {
    if (!canDeleteFromStatus(link.status)) return;
    const label = link.productName || "Order Pembayaran";
    if (
      !window.confirm(
        `Hapus riwayat "${label}" (${link.status}) beserta bukti pembayarannya secara permanen?`
      )
    ) {
      return;
    }

    setActionBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/payment-links/${link.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Gagal menghapus riwayat pembayaran.");
        return;
      }
      setActionNotice("Riwayat pembayaran berhasil dihapus.");
      await loadQueue(filter);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setActionBusy(false);
    }
  }

  const deletableLinksCount = useMemo(
    () => links.filter((l) => canDeleteFromStatus(l.status)).length,
    [links]
  );

  async function handleClearHistory() {
    if (deletableLinksCount === 0) return;
    const scopeParam =
      filter === "APPROVED" || filter === "REJECTED" || filter === "EXPIRED"
        ? filter
        : "HISTORY";
    const scopeDesc =
      scopeParam === "HISTORY"
        ? "semua riwayat yang telah berhasil (APPROVED) dan gagal (REJECTED/EXPIRED)"
        : `semua riwayat berstatus ${scopeParam}`;

    if (
      !window.confirm(
        `Hapus permanen ${deletableLinksCount} data (${scopeDesc}) beserta file bukti terkait? Pesanan aktif (PENDING/VERIFYING) tidak akan terhapus.`
      )
    ) {
      return;
    }

    setActionBusy(true);
    setError(null);
    setActionNotice(null);
    try {
      const res = await fetch(
        `/api/admin/payment-links?status=${scopeParam}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        deletedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Gagal membersihkan riwayat pembayaran.");
        return;
      }
      setActionNotice(
        `${data.deletedCount ?? 0} riwayat pembayaran berhasil dihapus.`
      );
      await loadQueue(filter);
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setActionBusy(false);
    }
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="stack-md">
      {/* Status Filter Bar */}
      <div className="row-between row-wrap">
        <div className="row-wrap" role="tablist" aria-label="Filter Status">
          {VALID_STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              role="tab"
              aria-selected={filter === st}
              className={`btn btn-sm ${
                filter === st ? "btn-primary" : "btn-secondary"
              }`}
              onClick={() => {
                setFilter(st);
                setActionNotice(null);
              }}
            >
              {st === "ALL" ? "SEMUA" : st}
            </button>
          ))}
        </div>

        <div className="row-wrap">
          {deletableLinksCount > 0 && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void handleClearHistory()}
              disabled={actionBusy || loading}
            >
              <Trash2 size={13} />
              <span>Bersihkan Riwayat ({deletableLinksCount})</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void loadQueue(filter)}
            disabled={loading}
          >
            <RefreshCw size={13} />
            <span>{loading ? "Memuat..." : "Muat Ulang"}</span>
          </button>
        </div>
      </div>

      {error && <div className="callout callout--error">{error}</div>}
      {actionNotice && (
        <div className="callout callout--success">{actionNotice}</div>
      )}

      {links.length === 0 && !loading ? (
        <section className="surface surface-pad">
          <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
            Belum ada tautan pembayaran untuk filter <strong>{filter}</strong>.
          </p>
        </section>
      ) : (
        <div className="queue-layout">
          {/* Left List */}
          <section className="surface">
            <div className="surface-header">
              <h2 className="surface-title" style={{ fontSize: "var(--text-base)" }}>
                Daftar Order ({links.length})
              </h2>
            </div>
            <div className="surface-pad-sm stack-xs">
              {links.map((link) => {
                const isSelected = link.id === selectedLink?.id;
                return (
                  <button
                    key={link.id}
                    type="button"
                    className="method-option"
                    data-selected={isSelected}
                    onClick={() => {
                      setSelectedId(link.id);
                      setActionNotice(null);
                      setError(null);
                    }}
                  >
                    <div className="stack-xs" style={{ gap: 3, minWidth: 0 }}>
                      <div className="row-wrap">
                        <strong style={{ fontSize: "var(--text-sm)" }}>
                          {link.productName || "Order Pembayaran"}
                        </strong>
                        <span className={`badge badge--${link.status}`}>
                          {link.status}
                        </span>
                      </div>
                      <span
                        className="mono"
                        style={{
                          fontSize: "var(--text-xs)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {formatIdr(link.price)} · {link.proofs.length} bukti
                      </span>
                      <span
                        style={{
                          fontSize: "var(--text-xs)",
                          color: "var(--text-muted)",
                        }}
                      >
                        Dibuat {formatDateTimeId(link.createdAt)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right Review Panel */}
          {selectedLink && (
            <section className="surface">
              <div className="surface-header">
                <div>
                  <div className="row-wrap">
                    <h2 className="surface-title">
                      {selectedLink.productName || "Order Pembayaran"}
                    </h2>
                    <span className={`badge badge--${selectedLink.status}`}>
                      {selectedLink.status}
                    </span>
                  </div>
                  <p className="surface-subtitle mono">
                    {formatIdr(selectedLink.price)} · /pay/{selectedLink.token}
                  </p>
                </div>

                <div className="row">
                  <CopyButton
                    value={`${origin}/pay/${selectedLink.token}`}
                    label="Salin Link"
                  />
                  <a
                    href={`/pay/${selectedLink.token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    <ExternalLink size={13} />
                    <span>Buka</span>
                  </a>
                </div>
              </div>

              <div className="surface-pad stack-md">
                {/* Order Metadata */}
                <div className="detail-box stack-xs">
                  {selectedLink.productType && (
                    <div className="row-between">
                      <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                        Jenis Produk
                      </span>
                      <span style={{ fontSize: "var(--text-sm)" }}>
                        {selectedLink.productType}
                      </span>
                    </div>
                  )}
                  <div className="row-between">
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                      Batas Waktu
                    </span>
                    <span style={{ fontSize: "var(--text-sm)" }}>
                      {formatDateTimeId(selectedLink.expiresAt)}
                    </span>
                  </div>
                  <div className="row-between">
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                      Izin Unggah Ulang
                    </span>
                    <span style={{ fontSize: "var(--text-sm)" }}>
                      {selectedLink.allowReupload ? "Diizinkan" : "Tidak"}
                    </span>
                  </div>
                </div>

                {/* Proof Preview via On-Demand Short-Lived Signed URL */}
                {latestProof ? (
                  <div className="stack-sm">
                    <div className="row-between">
                      <strong style={{ fontSize: "var(--text-sm)" }}>
                        Bukti Pembayaran Terbaru (Signed URL Privat)
                      </strong>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void fetchSignedProofUrl(latestProof.id)}
                        disabled={loadingProofId === latestProof.id}
                      >
                        <ImageIcon size={13} />
                        <span>
                          {loadingProofId === latestProof.id
                            ? "Memuat..."
                            : "Segarkan Preview"}
                        </span>
                      </button>
                    </div>

                    {signedUrls[latestProof.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={signedUrls[latestProof.id]}
                        alt="Bukti transfer pelanggan"
                        className="proof-preview-frame"
                      />
                    ) : (
                      <div className="detail-box">
                        <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                          {loadingProofId === latestProof.id
                            ? "Membuat Signed URL privat dari server..."
                            : "Pratinjau belum tersedia (pastikan Private Storage terkonfigurasi)."}
                        </p>
                      </div>
                    )}

                    {/* Immutable Snapshot Metadata */}
                    <div className="detail-box stack-xs">
                      <strong style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                        SNAPSHOT METODE SAAT UNGGAH (IMUTABEL)
                      </strong>
                      <div className="row-between">
                        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                          Penyedia
                        </span>
                        <strong style={{ fontSize: "var(--text-sm)" }}>
                          {latestProof.selectedMethodSnapshot.providerName} (
                          {latestProof.selectedMethodSnapshot.category})
                        </strong>
                      </div>
                      {latestProof.selectedMethodSnapshot.accountNumber && (
                        <div className="row-between">
                          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                            Rekening Tujuan
                          </span>
                          <span className="mono" style={{ fontSize: "var(--text-sm)" }}>
                            {latestProof.selectedMethodSnapshot.accountNumber} ·{" "}
                            {latestProof.selectedMethodSnapshot.accountName}
                          </span>
                        </div>
                      )}
                      <div className="row-between">
                        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                          Diunggah
                        </span>
                        <span style={{ fontSize: "var(--text-sm)" }}>
                          {formatDateTimeId(latestProof.uploadedAt)}
                        </span>
                      </div>
                      {latestProof.senderNote && (
                        <div className="row-between row-wrap">
                          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                            WhatsApp / Email Pembeli
                          </span>
                          <div className="row">
                            <strong
                              className="mono"
                              style={{ fontSize: "var(--text-sm)" }}
                            >
                              {latestProof.senderNote}
                            </strong>
                            <CopyButton
                              value={latestProof.senderNote}
                              label="Salin"
                            />
                          </div>
                        </div>
                      )}
                      {latestProof.adminNote && (
                        <div className="row-between">
                          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                            Catatan Admin
                          </span>
                          <span style={{ fontSize: "var(--text-sm)" }}>
                            {latestProof.adminNote}
                          </span>
                        </div>
                      )}
                    </div>

                    {selectedLink.proofs.length > 1 && (
                      <div className="stack-xs">
                        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                          Riwayat Bukti Sebelumnya ({selectedLink.proofs.length - 1})
                        </span>
                        {selectedLink.proofs.slice(1).map((oldProof) => (
                          <div
                            key={oldProof.id}
                            className="detail-box row-between row-wrap"
                          >
                            <span style={{ fontSize: "var(--text-xs)" }}>
                              {oldProof.selectedMethodSnapshot.providerName} ·{" "}
                              {formatDateTimeId(oldProof.uploadedAt)}
                              {oldProof.adminNote
                                ? ` · Catatan: ${oldProof.adminNote}`
                                : ""}
                            </span>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                void fetchSignedProofUrl(oldProof.id)
                              }
                            >
                              {signedUrls[oldProof.id] ? "Buka URL" : "Sign URL"}
                            </button>
                            {signedUrls[oldProof.id] && (
                              <a
                                href={signedUrls[oldProof.id]}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-ghost btn-sm"
                              >
                                Lihat Gambar
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="detail-box">
                    <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                      Belum ada bukti pembayaran yang diunggah pelanggan.
                    </p>
                  </div>
                )}

                <hr className="divider" />

                {/* Decision Controls */}
                {selectedLink.status === "VERIFYING" && (
                  <div className="stack-md">
                    <button
                      type="button"
                      className="btn btn-primary btn-lg btn-full"
                      disabled={actionBusy}
                      onClick={() => void handleApprove(selectedLink.id)}
                    >
                      <CheckCircle2 size={16} />
                      <span>
                        {actionBusy
                          ? "Memproses..."
                          : "APPROVE & Buka Konten Produk"}
                      </span>
                    </button>

                    <div className="detail-box stack-sm">
                      <strong style={{ fontSize: "var(--text-sm)" }}>
                        Tolak Pembayaran (REJECT)
                      </strong>
                      <textarea
                        className="textarea"
                        style={{ minHeight: 70 }}
                        placeholder="Opsional: tulis alasan penolakan (contoh: Nominal kurang / bukti buram)..."
                        value={rejectNote}
                        onChange={(e) => setRejectNote(e.target.value)}
                      />
                      <label className="row" style={{ cursor: "pointer", fontSize: "var(--text-sm)" }}>
                        <input
                          type="checkbox"
                          checked={allowReupload}
                          onChange={(e) => setAllowReupload(e.target.checked)}
                        />
                        <span>
                          Izinkan pelanggan unggah ulang (otomatis +15 menit)
                        </span>
                      </label>
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={actionBusy}
                        onClick={() => void handleReject(selectedLink.id)}
                      >
                        <XCircle size={15} />
                        <span>Tolak Bukti Pembayaran</span>
                      </button>
                    </div>
                  </div>
                )}

                {(selectedLink.status === "PENDING" ||
                  selectedLink.status === "EXPIRED") && (
                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    disabled={actionBusy}
                    onClick={() => void handleExtend(selectedLink.id)}
                  >
                    <Clock size={15} />
                    <span>
                      {actionBusy
                        ? "Memperpanjang..."
                        : "EXTEND (+15 Menit & Reset ke PENDING)"}
                    </span>
                  </button>
                )}

                {canDeleteFromStatus(selectedLink.status) && (
                  <button
                    type="button"
                    className="btn btn-danger btn-full"
                    disabled={actionBusy}
                    onClick={() => void handleDeleteOne(selectedLink)}
                  >
                    <Trash2 size={15} />
                    <span>
                      {actionBusy ? "Menghapus..." : "Hapus Riwayat Ini"}
                    </span>
                  </button>
                )}

                {/* Admin-only preview of locked delivery content & private file */}
                {(selectedLink.deliveryFile || selectedLink.deliveryContent) && (
                  <div className="stack-xs">
                    <strong style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                      DELIVERY CONTENT (TERKUNCI UNTUK PELANGGAN HINGGA APPROVED)
                    </strong>

                    {selectedLink.deliveryFile && (
                      <div className="detail-box row-between row-wrap">
                        <div style={{ minWidth: 0 }}>
                          <strong
                            style={{
                              fontSize: "var(--text-sm)",
                              wordBreak: "break-all",
                            }}
                          >
                            {selectedLink.deliveryFile.fileName}
                          </strong>
                          <p
                            className="mono"
                            style={{
                              fontSize: "var(--text-xs)",
                              color: "var(--text-secondary)",
                            }}
                          >
                            {formatFileSize(selectedLink.deliveryFile.size)} · Private File
                          </p>
                        </div>
                        <a
                          href={`/api/admin/payment-links/${selectedLink.id}/delivery-file`}
                          className="btn btn-secondary btn-sm"
                        >
                          <Download size={13} />
                          <span>Unduh File</span>
                        </a>
                      </div>
                    )}

                    {selectedLink.deliveryContent && (
                      <div
                        className="detail-box mono"
                        style={{
                          fontSize: "var(--text-xs)",
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-word",
                        }}
                      >
                        {selectedLink.deliveryContent}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
