import { NextResponse } from "next/server";
import { z } from "zod";
import { setAdminSessionCookie, verifyAdminCredentials } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Username wajib diisi.").max(120),
  password: z.string().min(1, "Password wajib diisi.").max(256),
});

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimit("login", clientIp);

  if (!rl.allowed) {
    return NextResponse.json(
      {
        error:
          "Terlalu banyak percobaan login. Silakan coba lagi dalam beberapa menit.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(
            Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))
          ),
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Input login tidak valid.",
      },
      { status: 400 }
    );
  }

  const check = verifyAdminCredentials(
    parsed.data.username,
    parsed.data.password
  );

  if (!check.valid) {
    return NextResponse.json(
      { error: check.reason ?? "Kredensial tidak valid." },
      { status: 401 }
    );
  }

  await setAdminSessionCookie(parsed.data.username.trim());

  return NextResponse.json({ ok: true });
}
