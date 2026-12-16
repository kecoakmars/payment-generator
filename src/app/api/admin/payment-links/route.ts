import crypto from "node:crypto";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { nanoid } from "nanoid";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  paymentLinks,
  paymentMethods,
  paymentProofs,
  type CustomManualMethod,
  type DeliveryFileMetadata,
  type PaymentLinkStatus,
  type PaymentProofRecord,
} from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { computeExpiryFromNow } from "@/lib/format";
import {
  createPaymentLinkSchema,
  hasAtLeastOneActiveMethod,
} from "@/lib/validators";
import {
  DELETABLE_HISTORY_STATUSES,
  VALID_STATUS_FILTERS,
  type StatusFilter,
} from "@/lib/state-machine";
import { validateUploadedDeliveryFile } from "@/lib/delivery-validation";
import { deletePrivateObject, uploadPrivateObject } from "@/lib/storage";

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

  if (!(VALID_STATUS_FILTERS as readonly string[]).includes(rawStatus)) {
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
      deliveryFile: link.deliveryFile
        ? {
            fileName: link.deliveryFile.fileName,
            contentType: link.deliveryFile.contentType,
            size: link.deliveryFile.size,
          }
        : null,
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
        buyerNote: p.buyerNote,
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
 * Supports text deliveryContent, private downloadable deliveryFile (uploaded
 * via multipart/form-data to Private Storage), or both.
 * Enforces server-side rule: at least ONE selected method (live master method
 * with isMaintenance === false, OR customManualMethods) must be ACTIVE.
 */
export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const contentType = request.headers.get("content-type") || "";
  let rawPayload: Record<string, unknown>;
  let rawDeliveryFile: File | null = null;

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const maybeFile = formData.get("deliveryFile");
      if (maybeFile instanceof File && maybeFile.size > 0) {
        rawDeliveryFile = maybeFile;
      }

      const rawAllowed = String(formData.get("allowedMethodIds") ?? "[]");
      const rawCustom = String(formData.get("customManualMethods") ?? "[]");

      let parsedAllowed: unknown = [];
      let parsedCustom: unknown = [];
      try {
        parsedAllowed = JSON.parse(rawAllowed);
      } catch {
        return NextResponse.json(
          { error: "Format allowedMethodIds tidak valid." },
          { status: 400 }
        );
      }
      try {
        parsedCustom = rawCustom ? JSON.parse(rawCustom) : [];
      } catch {
        return NextResponse.json(
          { error: "Format customManualMethods tidak valid." },
          { status: 400 }
        );
      }

      rawPayload = {
        productName: String(formData.get("productName") ?? ""),
        productType: String(formData.get("productType") ?? ""),
        description: String(formData.get("description") ?? ""),
        price: formData.get("price"),
        durationMinutes: formData.get("durationMinutes") ?? undefined,
        tnc: String(formData.get("tnc") ?? ""),
        deliveryContent: String(formData.get("deliveryContent") ?? ""),
        allowedMethodIds: parsedAllowed,
        customManualMethods: parsedCustom,
      };
    } else {
      rawPayload = (await request.json()) as Record<string, unknown>;
    }
  } catch {
    return NextResponse.json(
      { error: "Payload request tidak valid." },
      { status: 400 }
    );
  }

  const parsed = createPaymentLinkSchema.safeParse(rawPayload);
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

  let validatedDeliveryFile: Awaited<
    ReturnType<typeof validateUploadedDeliveryFile>
  > | null = null;
  if (rawDeliveryFile) {
    validatedDeliveryFile = await validateUploadedDeliveryFile(rawDeliveryFile);
    if (!validatedDeliveryFile.ok) {
      return NextResponse.json(
        { error: validatedDeliveryFile.error },
        { status: 400 }
      );
    }
  }

  const uniqueMethodIds = Array.from(new Set(data.allowedMethodIds));

  const customMethods: CustomManualMethod[] = (
    data.customManualMethods ?? []
  ).map((m) => ({
    id: `custom_${nanoid(10)}`,
    category: m.category,
    providerName:
      m.providerName.trim() ||
      (m.category === "BANK" ? "Transfer Bank" : "E-Wallet"),
    accountNumber: m.accountNumber.trim(),
    accountName: m.accountName.trim(),
  }));

  let uploadedDeliveryPath: string | null = null;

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

    let deliveryFileMeta: DeliveryFileMetadata | null = null;
    if (validatedDeliveryFile && validatedDeliveryFile.ok) {
      const storagePath = `deliveries/${crypto.randomUUID()}.${validatedDeliveryFile.extension}`;
      uploadedDeliveryPath = await uploadPrivateObject({
        storagePath,
        buffer: validatedDeliveryFile.buffer,
        contentType: validatedDeliveryFile.contentType,
      });
      deliveryFileMeta = {
        storagePath: uploadedDeliveryPath,
        fileName: validatedDeliveryFile.fileName,
        contentType: validatedDeliveryFile.contentType,
        size: validatedDeliveryFile.size,
      };
    }

    const validMasterIds = liveSelectedMasterMethods.map((m) => m.id);
    const serverNow = new Date();
    const expiresAt = computeExpiryFromNow(serverNow, data.durationMinutes);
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
        deliveryFile: deliveryFileMeta,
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
      if (uploadedDeliveryPath) {
        await deletePrivateObject(uploadedDeliveryPath);
      }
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
    if (uploadedDeliveryPath) {
      await deletePrivateObject(uploadedDeliveryPath);
    }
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

/**
 * Bulk delete completed or failed payment history (APPROVED, REJECTED, EXPIRED).
 * Never deletes active PENDING or VERIFYING links.
 */
export async function DELETE(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const rawStatus = (searchParams.get("status") || "HISTORY").toUpperCase();

  let targetStatuses: PaymentLinkStatus[];
  if (rawStatus === "HISTORY" || rawStatus === "ALL") {
    targetStatuses = [...DELETABLE_HISTORY_STATUSES];
  } else if (
    (DELETABLE_HISTORY_STATUSES as readonly string[]).includes(rawStatus)
  ) {
    targetStatuses = [rawStatus as PaymentLinkStatus];
  } else {
    return NextResponse.json(
      {
        error:
          "Hanya riwayat berstatus APPROVED, REJECTED, atau EXPIRED yang dapat dihapus.",
      },
      { status: 400 }
    );
  }

  try {
    const db = getDb();
    const targetLinks = await db
      .select({
        id: paymentLinks.id,
        deliveryFile: paymentLinks.deliveryFile,
      })
      .from(paymentLinks)
      .where(inArray(paymentLinks.status, targetStatuses));

    if (targetLinks.length === 0) {
      return NextResponse.json({ ok: true, deletedCount: 0 });
    }

    const linkIds = targetLinks.map((l) => l.id);
    const proofRows = await db
      .select({ storagePath: paymentProofs.storagePath })
      .from(paymentProofs)
      .where(inArray(paymentProofs.paymentLinkId, linkIds));

    const deletedRows = await db
      .delete(paymentLinks)
      .where(
        and(
          inArray(paymentLinks.id, linkIds),
          inArray(paymentLinks.status, targetStatuses)
        )
      )
      .returning({ id: paymentLinks.id });

    const pathsToDelete: string[] = proofRows.map((p) => p.storagePath);
    for (const l of targetLinks) {
      if (l.deliveryFile?.storagePath) {
        pathsToDelete.push(l.deliveryFile.storagePath);
      }
    }

    await Promise.all(
      pathsToDelete.map((storagePath) => deletePrivateObject(storagePath))
    );

    return NextResponse.json({
      ok: true,
      deletedCount: deletedRows.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghapus riwayat pembayaran.",
      },
      { status: 500 }
    );
  }
}
