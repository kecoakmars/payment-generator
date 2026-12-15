import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { checkRateLimit } from "@/lib/rate-limit";
import { resolvePaymentLinkByToken } from "@/lib/payment-resolution";
import { getStoreSettings } from "@/lib/store-settings";
import { CustomerCheckoutClient } from "@/components/customer/checkout-client";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  try {
    const link = await resolvePaymentLinkByToken(token);
    if (!link) {
      return {
        title: "Tautan Tidak Ditemukan",
        robots: { index: false, follow: false },
      };
    }
    return {
      title: link.productName
        ? `Pembayaran: ${link.productName}`
        : "Pembayaran",
      robots: { index: false, follow: false },
    };
  } catch {
    return {
      title: "Pembayaran",
      robots: { index: false, follow: false },
    };
  }
}

export default async function PayTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [{ token }, hdrs, settings] = await Promise.all([
    params,
    headers(),
    getStoreSettings(),
  ]);

  const forwarded = hdrs.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    hdrs.get("x-real-ip")?.trim() ||
    "127.0.0.1";

  const rl = await checkRateLimit("payRead", ip);
  if (!rl.allowed) {
    return (
      <div className="page-shell">
        <main className="main-container main-container--auth">
          <section className="surface surface-pad stack-sm">
            <h1 style={{ fontSize: "var(--text-xl)" }}>
              Terlalu Banyak Permintaan
            </h1>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
              Mohon tunggu beberapa saat sebelum memuat ulang halaman pembayaran.
            </p>
          </section>
        </main>
      </div>
    );
  }

  let payload = null;
  try {
    payload = await resolvePaymentLinkByToken(token);
  } catch {
    payload = null;
  }

  if (!payload) {
    notFound();
  }

  // Security Invariant #1: `payload` is produced by buildCustomerLinkPayload,
  // which NEVER includes `deliveryContent` unless status === 'APPROVED'.
  return (
    <CustomerCheckoutClient
      initialPayload={payload}
      storeSettings={settings}
    />
  );
}
