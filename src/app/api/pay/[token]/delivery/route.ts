import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentLinks } from "@/db/schema";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isValidTokenFormat } from "@/lib/payment-resolution";
import { readPrivateObjectStream } from "@/lib/storage";
import { sanitizeDeliveryFileName } from "@/lib/delivery-validation";

/**
 * Security Invariant #1 & #3:
 * Streams the private digital delivery file ONLY after strictly verifying on
 * the server that payment_links.status === 'APPROVED'.
 * Always serves with Content-Disposition: attachment + nosniff.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const ip = getClientIp(request);
  const rl = await checkRateLimit("payRead", ip);

  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan. Coba beberapa saat lagi." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { token } = await context.params;
  if (!isValidTokenFormat(token)) {
    return NextResponse.json(
      { error: "Tautan pembayaran tidak ditemukan." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const db = getDb();
    const rows = await db
      .select({
        status: paymentLinks.status,
        deliveryFile: paymentLinks.deliveryFile,
      })
      .from(paymentLinks)
      .where(eq(paymentLinks.token, token))
      .limit(1);

    const link = rows[0];
    if (!link) {
      return NextResponse.json(
        { error: "Tautan pembayaran tidak ditemukan." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Security Invariant #1: Hard server-side lock unless APPROVED
    if (link.status !== "APPROVED") {
      return NextResponse.json(
        { error: "Berkas pesanan belum dapat diunduh sebelum pembayaran dikonfirmasi." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!link.deliveryFile?.storagePath) {
      return NextResponse.json(
        { error: "Pesanan ini tidak memiliki lampiran berkas." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const blob = await readPrivateObjectStream(link.deliveryFile.storagePath);
    if (!blob) {
      return NextResponse.json(
        { error: "Berkas pesanan sedang tidak tersedia. Hubungi penjual." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const safeFileName = sanitizeDeliveryFileName(link.deliveryFile.fileName);
    const encodedFileName = encodeURIComponent(safeFileName);

    return new NextResponse(blob.stream, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(blob.size),
        "Content-Disposition": `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodedFileName}`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal mengunduh file produk." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
