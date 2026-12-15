import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  isValidTokenFormat,
  resolvePaymentLinkByToken,
} from "@/lib/payment-resolution";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const ip = getClientIp(request);
  const rl = await checkRateLimit("payRead", ip);

  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan. Coba beberapa saat lagi." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store, max-age=0",
          "Retry-After": String(
            Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))
          ),
        },
      }
    );
  }

  const { token } = await context.params;
  if (!isValidTokenFormat(token)) {
    return NextResponse.json(
      { error: "Tautan pembayaran tidak ditemukan." },
      { status: 404, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }

  try {
    const payload = await resolvePaymentLinkByToken(token);
    if (!payload) {
      return NextResponse.json(
        { error: "Tautan pembayaran tidak ditemukan." },
        { status: 404, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat status pembayaran." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
