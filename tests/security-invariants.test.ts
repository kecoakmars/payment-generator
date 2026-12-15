import { describe, expect, it, beforeEach, vi } from "vitest";
import { nanoid } from "nanoid";
import {
  buildCustomerLinkPayload,
  isValidTokenFormat,
  resolveCustomerMethods,
} from "@/lib/payment-resolution";
import { validateImageBuffer, MAX_UPLOAD_BYTES } from "@/lib/upload-validation";
import {
  canApproveFromStatus,
  canExtendFromStatus,
  canRejectFromStatus,
  canUploadProofForLink,
} from "@/lib/state-machine";
import { hasAtLeastOneActiveMethod } from "@/lib/validators";
import { hashAdminPassword, verifyScryptHash } from "@/lib/auth";
import {
  signAdminSessionToken,
  verifyAdminSessionToken,
} from "@/lib/auth-edge";
import {
  checkRateLimit,
  resetMemoryRateLimiterForTests,
} from "@/lib/rate-limit";
import { THEME_IDS, THEMES } from "@/config/themes";
import {
  createSignedMediaPath,
  verifySignedMediaParams,
} from "@/lib/signed-media";
import { getVercelBlobConfig } from "@/lib/env";
import type {
  PaymentLinkRecord,
  PaymentLinkStatus,
  PaymentMethodRecord,
} from "@/db/schema";

const SECRET_DELIVERY = "TOP-SECRET-LICENSE-KEY-9999-UNLOCKED-ONLY-ON-APPROVED";

function makeLinkRecord(
  overrides: Partial<PaymentLinkRecord> = {}
): PaymentLinkRecord {
  const now = new Date("2026-12-15T10:00:00.000Z");
  return {
    id: "00000000-0000-4000-8000-000000000001",
    token: nanoid(21),
    productName: "Lisensi Pro",
    productType: "Produk Digital",
    description: "Deskripsi lengkap",
    price: 150000,
    tnc: "Syarat & Ketentuan",
    deliveryContent: SECRET_DELIVERY,
    allowedMethodIds: [],
    customManualMethods: null,
    status: "PENDING",
    allowReupload: false,
    expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeMethodRecord(
  overrides: Partial<PaymentMethodRecord> = {}
): PaymentMethodRecord {
  const now = new Date("2026-12-15T10:00:00.000Z");
  return {
    id: "00000000-0000-4000-8000-000000000010",
    category: "BANK",
    providerName: "Bank BCA",
    accountNumber: "1234567890",
    accountName: "PT PayLink Studio",
    qrisImageUrl: null,
    isMaintenance: false,
    maintenanceNote: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Invariant #1 — Zero Data Leakage (delivery_content)", () => {
  const lockedStatuses: Exclude<PaymentLinkStatus, "APPROVED">[] = [
    "PENDING",
    "VERIFYING",
    "REJECTED",
    "EXPIRED",
  ];

  for (const status of lockedStatuses) {
    it(`NEVER serializes or exposes deliveryContent when status is ${status}`, () => {
      const link = makeLinkRecord({ status });
      const payload = buildCustomerLinkPayload({
        link,
        effectiveStatus: status,
        serverNow: new Date("2026-12-15T10:05:00.000Z"),
        methods: [],
        latestProofSummary: null,
      });

      expect("deliveryContent" in payload).toBe(false);
      expect(JSON.stringify(payload)).not.toContain(SECRET_DELIVERY);
      expect(JSON.stringify(payload)).not.toContain("deliveryContent");
    });
  }

  it("exclusively unlocks deliveryContent when status is APPROVED", () => {
    const link = makeLinkRecord({ status: "APPROVED" });
    const payload = buildCustomerLinkPayload({
      link,
      effectiveStatus: "APPROVED",
      serverNow: new Date("2026-12-15T10:20:00.000Z"),
      methods: [],
      latestProofSummary: null,
    });

    expect(payload.status).toBe("APPROVED");
    if (payload.status === "APPROVED") {
      expect(payload.deliveryContent).toBe(SECRET_DELIVERY);
    }
  });
});

describe("Module 3 — Live Maintenance Credential Stripping", () => {
  it("strips accountNumber, accountName, and QRIS signed URL when isMaintenance is true", async () => {
    const signSpy = vi.fn(async () => "https://signed.example.com/qris.png");
    const bankMaint = makeMethodRecord({
      id: "00000000-0000-4000-8000-000000000011",
      category: "BANK",
      providerName: "Bank Mandiri",
      accountNumber: "999888777666",
      accountName: "Rahasia Rekening",
      isMaintenance: true,
      maintenanceNote: "Gangguan mutasi sementara",
    });
    const qrisMaint = makeMethodRecord({
      id: "00000000-0000-4000-8000-000000000012",
      category: "QRIS",
      providerName: "QRIS Utama",
      accountNumber: null,
      accountName: "Merchant Utama",
      qrisImageUrl: "qris/secret-path.png",
      isMaintenance: true,
      maintenanceNote: "QRIS sedang maintenance",
    });

    const resolved = await resolveCustomerMethods({
      masterMethods: [bankMaint, qrisMaint],
      customManualMethods: null,
      includeQrisSignedUrls: true,
      signUrl: signSpy,
    });

    expect(signSpy).not.toHaveBeenCalled();
    for (const item of resolved) {
      expect(item.isMaintenance).toBe(true);
      expect(item.selectable).toBe(false);
      expect(item.accountNumber).toBeNull();
      expect(item.accountName).toBeNull();
      expect(item.qrisSignedUrl).toBeNull();
    }
    expect(JSON.stringify(resolved)).not.toContain("999888777666");
    expect(JSON.stringify(resolved)).not.toContain("Rahasia Rekening");
    expect(JSON.stringify(resolved)).not.toContain("secret-path.png");
  });

  it("returns credentials & signs QRIS URL when ACTIVE and upload window is open", async () => {
    const signSpy = vi.fn(async () => "https://signed.example.com/qris-ok.png");
    const qrisActive = makeMethodRecord({
      category: "QRIS",
      providerName: "QRIS Active",
      accountNumber: null,
      accountName: "PayLink Store",
      qrisImageUrl: "qris/active.png",
      isMaintenance: false,
    });

    const resolved = await resolveCustomerMethods({
      masterMethods: [qrisActive],
      customManualMethods: [
        {
          id: "custom_abc123",
          category: "EWALLET",
          providerName: "DANA Manual",
          accountNumber: "081234567890",
          accountName: "Owner",
        },
      ],
      includeQrisSignedUrls: true,
      signUrl: signSpy,
    });

    expect(signSpy).toHaveBeenCalledTimes(1);
    expect(resolved).toHaveLength(2);
    expect(resolved[0]?.selectable).toBe(true);
    expect(resolved[0]?.qrisSignedUrl).toBe("https://signed.example.com/qris-ok.png");
    expect(resolved[1]?.accountNumber).toBe("081234567890");
  });
});

describe("Invariant #2 & State Machine Rules", () => {
  it("enforces at least one ACTIVE method on link creation", () => {
    expect(
      hasAtLeastOneActiveMethod({
        liveSelectedMasterMethods: [],
        customManualMethods: [],
      })
    ).toBe(false);

    expect(
      hasAtLeastOneActiveMethod({
        liveSelectedMasterMethods: [{ id: "1", isMaintenance: true }],
        customManualMethods: null,
      })
    ).toBe(false);

    expect(
      hasAtLeastOneActiveMethod({
        liveSelectedMasterMethods: [
          { id: "1", isMaintenance: true },
          { id: "2", isMaintenance: false },
        ],
        customManualMethods: null,
      })
    ).toBe(true);

    expect(
      hasAtLeastOneActiveMethod({
        liveSelectedMasterMethods: [{ id: "1", isMaintenance: true }],
        customManualMethods: [{ providerName: "BCA Manual" }],
      })
    ).toBe(true);
  });

  it("enforces upload eligibility strictly against serverNow and allowReupload", () => {
    const expiresAt = new Date("2026-12-15T10:15:00.000Z");
    const beforeExpiry = new Date("2026-12-15T10:14:59.000Z");
    const afterExpiry = new Date("2026-12-15T10:15:01.000Z");

    expect(
      canUploadProofForLink({
        status: "PENDING",
        allowReupload: false,
        expiresAt,
        serverNow: beforeExpiry,
      })
    ).toBe(true);

    expect(
      canUploadProofForLink({
        status: "PENDING",
        allowReupload: false,
        expiresAt,
        serverNow: afterExpiry,
      })
    ).toBe(false);

    expect(
      canUploadProofForLink({
        status: "REJECTED",
        allowReupload: false,
        expiresAt,
        serverNow: beforeExpiry,
      })
    ).toBe(false);

    expect(
      canUploadProofForLink({
        status: "REJECTED",
        allowReupload: true,
        expiresAt,
        serverNow: beforeExpiry,
      })
    ).toBe(true);

    expect(
      canUploadProofForLink({
        status: "VERIFYING",
        allowReupload: true,
        expiresAt,
        serverNow: beforeExpiry,
      })
    ).toBe(false);
  });

  it("enforces admin state transitions for APPROVE, REJECT, and EXTEND", () => {
    expect(canApproveFromStatus("VERIFYING")).toBe(true);
    expect(canApproveFromStatus("PENDING")).toBe(false);
    expect(canApproveFromStatus("EXPIRED")).toBe(false);

    expect(canRejectFromStatus("VERIFYING")).toBe(true);
    expect(canRejectFromStatus("APPROVED")).toBe(false);

    expect(canExtendFromStatus("PENDING")).toBe(true);
    expect(canExtendFromStatus("EXPIRED")).toBe(true);
    expect(canExtendFromStatus("VERIFYING")).toBe(false);
    expect(canExtendFromStatus("APPROVED")).toBe(false);
  });
});

describe("Invariant #4 — Strict Magic Bytes & Max 3 MB Upload Validation", () => {
  it("accepts genuine JPEG, PNG, and WebP buffers", () => {
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const png = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const webp = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(validateImageBuffer(jpeg)).toMatchObject({
      ok: true,
      mimeType: "image/jpeg",
      extension: "jpg",
    });
    expect(validateImageBuffer(png)).toMatchObject({
      ok: true,
      mimeType: "image/png",
      extension: "png",
    });
    expect(validateImageBuffer(webp)).toMatchObject({
      ok: true,
      mimeType: "image/webp",
      extension: "webp",
    });
  });

  it("rejects SVG, HTML, scripts, random bytes, empty, and >3 MB payloads", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const html = Buffer.from("<!DOCTYPE html><html><body>xss</body></html>");
    const random = Buffer.from("not-an-image-at-all-1234567890");
    const empty = Buffer.alloc(0);
    const oversized = Buffer.alloc(MAX_UPLOAD_BYTES + 1);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;

    expect(validateImageBuffer(svg).ok).toBe(false);
    expect(validateImageBuffer(html).ok).toBe(false);
    expect(validateImageBuffer(random).ok).toBe(false);
    expect(validateImageBuffer(empty).ok).toBe(false);
    expect(validateImageBuffer(oversized).ok).toBe(false);
  });
});

describe("Invariant #5 & #6 — Auth Cryptography, Anti-Enumeration & Rate Limiting", () => {
  beforeEach(() => {
    resetMemoryRateLimiterForTests();
  });

  it("hashes and verifies admin password with scrypt timing-safe check", () => {
    const hash = hashAdminPassword("SuperSecure#2026");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyScryptHash("SuperSecure#2026", hash)).toBe(true);
    expect(verifyScryptHash("WrongPassword", hash)).toBe(false);
  });

  it("signs and verifies JWT admin session token and rejects tampering", async () => {
    process.env.AUTH_SESSION_SECRET = "0123456789abcdef0123456789abcdef";
    const token = await signAdminSessionToken("admin");
    const verified = await verifyAdminSessionToken(token);
    expect(verified?.sub).toBe("admin");
    expect(verified?.role).toBe("admin");

    const tampered = `${token.slice(0, -3)}xxx`;
    expect(await verifyAdminSessionToken(tampered)).toBeNull();
  });

  it("validates nanoid(21) tokens and rejects traversal / invalid tokens", () => {
    expect(isValidTokenFormat(nanoid(21))).toBe(true);
    expect(isValidTokenFormat("../etc/passwd")).toBe(false);
    expect(isValidTokenFormat("short")).toBe(false);
    expect(isValidTokenFormat("abc' OR 1=1--")).toBe(false);
  });

  it("enforces in-memory rate limit fallback when Upstash env is unset", async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;

    for (let i = 0; i < 10; i++) {
      const res = await checkRateLimit("proofUpload", "192.0.2.10");
      expect(res.allowed).toBe(true);
      expect(res.provider).toBe("memory");
    }

    const blocked = await checkRateLimit("proofUpload", "192.0.2.10");
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("registers all 5 themes with both Day and Dark mode palettes", () => {
    expect(THEME_IDS).toHaveLength(5);
    for (const id of THEME_IDS) {
      const def = THEMES[id];
      expect(def.swatches.light.bg).toBeTruthy();
      expect(def.swatches.dark.bg).toBeTruthy();
      expect(def.swatches.light.accent).toBeTruthy();
      expect(def.swatches.dark.accent).toBeTruthy();
    }
  });
});

describe("Invariant #3 — Private Vercel Blob HMAC Signed Media URLs", () => {
  it("signs and verifies valid short-lived proof and QRIS URLs", () => {
    process.env.AUTH_SESSION_SECRET = "0123456789abcdef0123456789abcdef";
    const nowSec = 1797340000;

    const signedUrl = createSignedMediaPath({
      storagePath: "proofs/link-1/abc.jpg",
      expiresInSeconds: 180,
      nowSeconds: nowSec,
    });
    const parsed = new URL(signedUrl, "http://localhost");

    const okRes = verifySignedMediaParams({
      path: parsed.searchParams.get("path"),
      purpose: parsed.searchParams.get("purpose"),
      exp: parsed.searchParams.get("exp"),
      sig: parsed.searchParams.get("sig"),
      nowSeconds: nowSec + 60,
    });
    expect(okRes).toEqual({
      ok: true,
      path: "proofs/link-1/abc.jpg",
      purpose: "proof",
    });

    // Expired after TTL
    const expiredRes = verifySignedMediaParams({
      path: parsed.searchParams.get("path"),
      purpose: parsed.searchParams.get("purpose"),
      exp: parsed.searchParams.get("exp"),
      sig: parsed.searchParams.get("sig"),
      nowSeconds: nowSec + 181,
    });
    expect(expiredRes.ok).toBe(false);

    // Tampered signature
    const tamperedRes = verifySignedMediaParams({
      path: parsed.searchParams.get("path"),
      purpose: parsed.searchParams.get("purpose"),
      exp: parsed.searchParams.get("exp"),
      sig: `${parsed.searchParams.get("sig")}x`,
      nowSeconds: nowSec + 10,
    });
    expect(tamperedRes.ok).toBe(false);

    // Cross-purpose attack (trying to access proofs/ under purpose=qris)
    const crossPurposeRes = verifySignedMediaParams({
      path: "proofs/link-1/abc.jpg",
      purpose: "qris",
      exp: parsed.searchParams.get("exp"),
      sig: parsed.searchParams.get("sig"),
      nowSeconds: nowSec + 10,
    });
    expect(crossPurposeRes.ok).toBe(false);
  });

  it("rejects path traversal in signed media URLs", () => {
    process.env.AUTH_SESSION_SECRET = "0123456789abcdef0123456789abcdef";
    expect(() =>
      createSignedMediaPath({
        storagePath: "proofs/../secret.png",
        expiresInSeconds: 180,
      })
    ).toThrow();
  });

  it("auto-detects both Vercel Blob OIDC (BLOB_STORE_ID) and token mode", () => {
    delete process.env.BLOB_STORE_ID;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    expect(getVercelBlobConfig()).toBeNull();

    process.env.BLOB_STORE_ID = "store_test123";
    expect(getVercelBlobConfig()).toEqual({
      mode: "oidc",
      storeId: "store_test123",
    });

    delete process.env.BLOB_STORE_ID;
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test";
    expect(getVercelBlobConfig()).toEqual({
      mode: "token",
      token: "vercel_blob_rw_test",
    });

    delete process.env.BLOB_READ_WRITE_TOKEN;
  });
});

