"use client";

import { useState } from "react";
import { Plus, Trash2, Upload, Wrench } from "lucide-react";
import type { PaymentMethodCategory } from "@/db/schema";
import type { AdminPaymentMethodDTO } from "./types";

export function MethodsPanel({
  methods,
  onRefresh,
  onMethodUpdated,
}: {
  methods: AdminPaymentMethodDTO[];
  onRefresh: () => Promise<void>;
  onMethodUpdated: (updated: AdminPaymentMethodDTO) => void;
}) {
  const [category, setCategory] = useState<PaymentMethodCategory>("BANK");
  const [providerName, setProviderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [qrisFile, setQrisFile] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteEdits, setNoteEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setCreating(true);

    try {
      let res: Response;
      if (category === "QRIS") {
        if (!qrisFile) {
          setError("Silakan pilih gambar QRIS (JPG/PNG/WebP, maks 3 MB).");
          setCreating(false);
          return;
        }
        const fd = new FormData();
        fd.append("category", category);
        fd.append("providerName", providerName.trim());
        if (accountName.trim()) fd.append("accountName", accountName.trim());
        fd.append("qrisImage", qrisFile);
        res = await fetch("/api/admin/payment-methods", {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch("/api/admin/payment-methods", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category,
            providerName: providerName.trim(),
            accountNumber: accountNumber.trim(),
            accountName: accountName.trim(),
          }),
        });
      }

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Gagal menambahkan metode pembayaran.");
        return;
      }

      setProviderName("");
      setAccountNumber("");
      setAccountName("");
      setQrisFile(null);
      setSuccess("Metode pembayaran berhasil ditambahkan.");
      await onRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleMaintenance(method: AdminPaymentMethodDTO) {
    setBusyId(method.id);
    setError(null);
    const nextState = !method.isMaintenance;
    const note =
      noteEdits[method.id] ??
      method.maintenanceNote ??
      "Sedang dalam pemeliharaan sementara.";

    try {
      const res = await fetch(
        `/api/admin/payment-methods/${method.id}/maintenance`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            isMaintenance: nextState,
            maintenanceNote: nextState ? note : null,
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
      setError("Koneksi terputus saat mengubah status.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(method: AdminPaymentMethodDTO) {
    if (!window.confirm(`Hapus metode "${method.providerName}"?`)) {
      return;
    }
    setBusyId(method.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/payment-methods/${method.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Gagal menghapus metode.");
        return;
      }
      await onRefresh();
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-generator-grid">
      {/* Add Method Form */}
      <section className="surface">
        <div className="surface-header">
          <div>
            <h2 className="surface-title">Tambah Master Metode</h2>
            <p className="surface-subtitle">
              QRIS disimpan pada Private Bucket dan hanya disajikan saat ACTIVE.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreate} className="surface-pad stack-md">
          {error && <div className="callout callout--error">{error}</div>}
          {success && <div className="callout callout--success">{success}</div>}

          <div className="field">
            <label htmlFor="pm-category" className="field-label">
              Kategori
            </label>
            <select
              id="pm-category"
              className="select"
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as PaymentMethodCategory)
              }
            >
              <option value="BANK">Transfer Bank (BANK)</option>
              <option value="EWALLET">E-Wallet (EWALLET)</option>
              <option value="QRIS">QRIS Statis (QRIS)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="pm-provider" className="field-label">
              Nama Penyedia
            </label>
            <input
              id="pm-provider"
              className="input"
              value={providerName}
              onChange={(e) => setProviderName(e.target.value)}
              placeholder={
                category === "QRIS"
                  ? "Contoh: QRIS Toko Utama"
                  : category === "BANK"
                    ? "Contoh: Bank BCA"
                    : "Contoh: GoPay / DANA / OVO"
              }
              required
            />
          </div>

          {category !== "QRIS" ? (
            <>
              <div className="field">
                <label htmlFor="pm-number" className="field-label">
                  Nomor Rekening / Akun
                </label>
                <input
                  id="pm-number"
                  className="input mono"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Contoh: 1234567890"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="pm-holder" className="field-label">
                  Atas Nama
                </label>
                <input
                  id="pm-holder"
                  className="input"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="Nama pemilik rekening"
                  required
                />
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="pm-qris-merchant" className="field-label">
                  Nama Merchant QRIS (Opsional)
                </label>
                <input
                  id="pm-qris-merchant"
                  className="input"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="Contoh: PT PayLink Studio"
                />
              </div>

              <div className="field">
                <label htmlFor="pm-qris-file" className="field-label">
                  <span>Gambar QRIS</span>
                  <span className="field-hint">JPG, PNG, WebP · Maks 3 MB</span>
                </label>
                <input
                  id="pm-qris-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="input"
                  onChange={(e) => setQrisFile(e.target.files?.[0] ?? null)}
                  required
                />
              </div>
            </>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={creating}
          >
            {category === "QRIS" ? <Upload size={15} /> : <Plus size={15} />}
            <span>{creating ? "Menyimpan..." : "Simpan Metode Pembayaran"}</span>
          </button>
        </form>
      </section>

      {/* Master List */}
      <section className="surface">
        <div className="surface-header">
          <div>
            <h2 className="surface-title">Daftar Master ({methods.length})</h2>
            <p className="surface-subtitle">
              Perubahan status maintenance langsung menyebar ke tautan PENDING.
            </p>
          </div>
        </div>

        <div className="surface-pad stack-sm">
          {methods.length === 0 ? (
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
              Belum ada metode pembayaran tersimpan.
            </p>
          ) : (
            methods.map((method) => {
              const isBusy = busyId === method.id;
              return (
                <div key={method.id} className="detail-box stack-sm">
                  <div className="row-between row-wrap">
                    <div>
                      <div className="row-wrap">
                        <strong>{method.providerName}</strong>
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
                            marginTop: 4,
                          }}
                        >
                          {method.accountNumber} · a.n. {method.accountName}
                        </p>
                      )}
                      {method.category === "QRIS" && method.accountName && (
                        <p
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--text-secondary)",
                            marginTop: 4,
                          }}
                        >
                          Merchant: {method.accountName}
                        </p>
                      )}
                    </div>

                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isBusy}
                        onClick={() => handleToggleMaintenance(method)}
                      >
                        <Wrench size={13} />
                        <span>
                          {method.isMaintenance ? "Aktifkan" : "Maintenance"}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={isBusy}
                        onClick={() => handleDelete(method)}
                        aria-label={`Hapus ${method.providerName}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {method.category === "QRIS" && method.qrisPreviewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={method.qrisPreviewUrl}
                      alt={`QRIS ${method.providerName}`}
                      className="qris-frame"
                      style={{ maxWidth: 160, margin: 0 }}
                    />
                  )}

                  <input
                    type="text"
                    className="input"
                    style={{ fontSize: "var(--text-xs)", padding: "6px 10px" }}
                    placeholder="Catatan maintenance (ditampilkan ke pelanggan saat dikunci)"
                    value={noteEdits[method.id] ?? method.maintenanceNote ?? ""}
                    onChange={(e) =>
                      setNoteEdits((prev) => ({
                        ...prev,
                        [method.id]: e.target.value,
                      }))
                    }
                  />
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
