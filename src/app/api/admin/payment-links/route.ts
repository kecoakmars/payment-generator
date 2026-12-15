import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { nanoid } from "nanoid";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  paymentLinks,
  paymentMethods,
  paymentProofs,
  type CustomManualMethod,
  type PaymentLinkStatus,
  type PaymentProofRecord,
} from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { computeExpiryFromNow } from "@/lib/format";
import {
  createPaymentLinkSchema,
  hasAtLeastOneActiveMethod,
} from "@/lib/validators";
import { VALID_STATUS_FILTERS, type StatusFilter } from "@/lib/state-machine";

/**
 * Module 4: List payment_links filterable by status, joined with payment_proofs
 * metadata (1-to-Many ordered newest first). Private proof previews are signed
 * on demand via /api/admin/proofs/[proofId]/signed-url.
 */
export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const rawStatus = (searchParams.get("status") || "ALL").toUpperCase();

  if (
    !(VALID_STATUS_FILTERS as readonly string[]).includes(rawStatus)
  ) {
    return NextResponse.json(
      { error: "Filter status tidak valid." },
      { status: 400 }
    );
  }

  const statusFilter = rawStatus as StatusFilter;

  try {
    const db = getDb();
    const serverNow = new Date();

    // Server-side expiry sweep so admin queue never displays stale PENDING rows
    await db
      .update(paymentLinks)
      .set({ status: "EXPIRED", updatedAt: serverNow })
      .where(
        and(
          eq(paymentLinks.status, "PENDING"),
          lt(paymentLinks.expiresAt, serverNow)
        )
      );

    const links =
      statusFilter === "ALL"
        ? await db
            .select()
            .from(paymentLinks)
            .orderBy(desc(paymentLinks.createdAt))
            .limit(100)
        : await db
            .select()
            .from(paymentLinks)
            .where(eq(paymentLinks.status, statusFilter as PaymentLinkStatus))
            .orderBy(desc(paymentLinks.createdAt))
            .limit(100);

    const linkIds = links.map((l) => l.id);
    const proofs =
      linkIds.length > 0
        ? await db
            .select()
            .from(paymentProofs)
            .where(inArray(paymentProofs.paymentLinkId, linkIds))
            .orderBy(desc(paymentProofs.uploadedAt))
        : ([] as PaymentProofRecord[]);

    const proofsByLink = new Map<string, PaymentProofRecord[]>();
    for (const proof of proofs) {
      const arr = proofsByLink.get(proof.paymentLinkId) ?? [];
      arr.push(proof);
      proofsByLink.set(proof.paymentLinkId, arr);
    }

    const items = links.map((link) => ({
      id: link.id,
      token: link.token,
      productName: link.productName,
      productType: link.productType,
      description: link.description,
      price: link.price,
      tnc: link.tnc,
      deliveryContent: link.deliveryContent,
      allowedMethodIds: link.allowedMethodIds,
      customManualMethods: link.customManualMethods,
      status: link.status,
      allowReupload: link.allowReupload,
      expiresAt: link.expiresAt.toISOString(),
      createdAt: link.createdAt.toISOString(),
      updatedAt: link.updatedAt.toISOString(),
      proofs: (proofsByLink.get(link.id) ?? []).map((p) => ({
        id: p.id,
        paymentLinkId: p.paymentLinkId,
        selectedMethodSnapshot: p.selectedMethodSnapshot,
        storagePath: p.storagePath,
        senderNote: p.senderNote,
        adminNote: p.adminNote,
        uploadedAt: p.uploadedAt.toISOString(),
        reviewedAt: p.reviewedAt ? p.reviewedAt.toISOString() : null,
        signedUrl: null,
      })),
    }));

    return NextResponse.json(
      {
        links: items,
        serverTime: serverNow.toISOString(),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memuat antrean pembayaran.",
      },
      { status: 500 }
    );
  }
}

/**
 * Module 2: Create a temporary payment link.
 * Enforces server-side rule: at least ONE selected method (live master method
 * with isMaintenance === false, OR customManualMethods) must be ACTIVE.
 */
export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = createPaymentLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Data pembuatan tautan tidak valid.",
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const uniqueMethodIds = Array.from(new Set(data.allowedMethodIds));

  const customMethods: CustomManualMethod[] = (
    data.customManualMethods ?? []
  ).map((m) => ({
    id: `custom_${nanoid(10)}`,
    category: m.category,
    providerName: m.providerName,
    accountNumber: m.accountNumber,
    accountName: m.accountName,
  }));

  try {
    const db = getDb();

    const liveSelectedMasterMethods =
      uniqueMethodIds.length > 0
        ? await db
            .select({
              id: paymentMethods.id,
              isMaintenance: paymentMethods.isMaintenance,
            })
            .from(paymentMethods)
            .where(inArray(paymentMethods.id, uniqueMethodIds))
        : [];

    if (
      !hasAtLeastOneActiveMethod({
        liveSelectedMasterMethods,
        customManualMethods: customMethods,
      })
    ) {
      return NextResponse.json(
        {
          error:
            "Minimal satu metode pembayaran berstatus ACTIVE (atau metode manual sekali pakai) wajib dipilih sebelum membuat tautan.",
        },
        { status: 400 }
      );
    }

    const validMasterIds = liveSelectedMasterMethods.map((m) => m.id);
    const serverNow = new Date();
    const expiresAt = computeExpiryFromNow(serverNow);
    // Security Invariant #6: Cryptographically random anti-enumeration token
    const token = nanoid(21);

    const [created] = await db
      .insert(paymentLinks)
      .values({
        token,
        productName: data.productName,
        productType: data.productType,
        description: data.description,
        price: data.price,
        tnc: data.tnc,
        deliveryContent: data.deliveryContent,
        allowedMethodIds: validMasterIds,
        customManualMethods: customMethods.length > 0 ? customMethods : null,
        status: "PENDING",
        allowReupload: false,
        expiresAt,
        createdAt: serverNow,
        updatedAt: serverNow,
      })
      .returning({
        id: paymentLinks.id,
        token: paymentLinks.token,
        productName: paymentLinks.productName,
        price: paymentLinks.price,
        status: paymentLinks.status,
        expiresAt: paymentLinks.expiresAt,
        createdAt: paymentLinks.createdAt,
      });

    if (!created) {
      return NextResponse.json(
        { error: "Gagal membuat tautan pembayaran." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        link: created,
        path: `/pay/${created.token}`,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat membuat tautan pembayaran.",
      },
      { status: 500 }
    );
  }
}
