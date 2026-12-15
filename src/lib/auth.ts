import crypto from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getAdminAuthConfig } from "@/lib/env";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  type AdminSessionPayload,
  signAdminSessionToken,
  verifyAdminSessionToken,
} from "@/lib/auth-edge";

export class UnauthorizedAdminError extends Error {
  constructor(message = "Admin authentication required.") {
    super(message);
    this.name = "UnauthorizedAdminError";
  }
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyScryptHash(password: string, encodedHash: string): boolean {
  const parts = encodedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, storedHex] = parts;
  if (!salt || !storedHex || storedHex.length % 2 !== 0) {
    return false;
  }

  try {
    const storedBuf = Buffer.from(storedHex, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, storedBuf.length);
    if (storedBuf.length !== derivedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(storedBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function verifyAdminCredentials(
  usernameInput: string,
  passwordInput: string
): { valid: boolean; reason?: string } {
  const cfg = getAdminAuthConfig();

  if (!cfg.sessionSecret || cfg.sessionSecret.length < 16) {
    return {
      valid: false,
      reason: "Server authentication is not configured (AUTH_SESSION_SECRET).",
    };
  }

  if (!cfg.passwordHash && !cfg.passwordPlain) {
    return {
      valid: false,
      reason:
        "Server authentication is not configured (ADMIN_PASSWORD or ADMIN_PASSWORD_HASH).",
    };
  }

  const userOk = timingSafeCompareStrings(
    usernameInput.trim().toLowerCase(),
    cfg.username.toLowerCase()
  );

  let passOk = false;
  if (cfg.passwordHash) {
    passOk = verifyScryptHash(passwordInput, cfg.passwordHash);
  } else if (cfg.passwordPlain) {
    passOk = timingSafeCompareStrings(passwordInput, cfg.passwordPlain);
  }

  if (!userOk || !passOk) {
    return { valid: false, reason: "Username atau password tidak valid." };
  }

  return { valid: true };
}

export async function setAdminSessionCookie(username: string): Promise<void> {
  const token = await signAdminSessionToken(username);
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getAdminSession(): Promise<AdminSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(token);
}

/**
 * Defense-in-depth server guard for Server Components and Server Actions.
 * Throws UnauthorizedAdminError if called in non-page contexts, or redirects
 * when { redirectOnFail: true } is supplied by page components.
 */
export async function requireAdmin(options?: {
  redirectOnFail?: boolean;
}): Promise<AdminSessionPayload> {
  const session = await getAdminSession();
  if (!session) {
    if (options?.redirectOnFail) {
      redirect("/login");
    }
    throw new UnauthorizedAdminError();
  }
  return session;
}

/**
 * Defense-in-depth guard for API Route Handlers under /api/admin/*.
 */
export async function requireAdminApi(): Promise<
  | { ok: true; session: AdminSessionPayload }
  | { ok: false; response: NextResponse }
> {
  const session = await getAdminSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Unauthorized. Admin session required." },
        { status: 401 }
      ),
    };
  }
  return { ok: true, session };
}
