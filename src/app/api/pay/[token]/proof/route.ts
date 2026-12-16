import crypto from "node:crypto";
import { and, eq, gte, lt, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  paymentLinks,
  paymentMethods,
  paymentProofs,
  type MethodSnapshot,
} from "@/db/schema";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isValidTokenFormat } from "@/lib/payment-resolution";
import { proofUploadFieldsSchema } from "@/lib/validators";
import { validateUploadedImageFile } from "@/lib/upload-validation";
import { deletePrivateObject, uploadPrivateObject } from "@/lib/storage";

class AtomicUploadAbortError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  // Rate limiting on public proof upload endpoint
  const ip = getClientIp(request);
  const rl = await checkRateLimit("proofUpload", ip);

  if (!rl.allowed) {
    return NextResponse.json(
      {
        error:
          "Batas percobaan unggah bukti tercapai. Silakan coba lagi beberapa menit lagi.",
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

  const { token } = await context.params;
  if (!isValidTokenFormat(token)) {
    return NextResponse.json(
      { error: "Tautan pembayaran tidak ditemukan." },
      { status: 404 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Request harus menggunakan multipart/form-data." },
      { status: 400 }
    );
  }

  const parsedFields = proofUploadFieldsSchema.safeParse({
    selectedMethodId: String(formData.get("selectedMethodId") ?? ""),
    senderNote: String(formData.get("senderNote") ?? ""),
    buyerNote: formData.get("buyerNote")
      ? String(formData.get("buyerNote"))
      : "",
  });

  if (!parsedFields.success) {
    return NextResponse.json(
      {
        error:
          parsedFields.error.issues[0]?.message ??
          "Data bukti pembayaran tidak valid.",
      },
      { status: 400 }
    );
  }

  const rawFile = formData.get("proofImage");
  if (!(rawFile instanceof File)) {
    return NextResponse.json(
      { error: "File gambar bukti transfer wajib diunggah." },
      { status: 400 }
    );
  }

  // Security Invariant #4: Strict magic-byte & <= 3 MB validation on server
  const validatedImage = await validateUploadedImageFile(rawFile);
  if (!validatedImage.ok) {
    return NextResponse.json({ error: validatedImage.error }, { status: 400 });
  }

  const db = getDb();
  const serverNow = new Date();

  const linkRows = await db
    .select()
    .from(paymentLinks)
    .where(eq(paymentLinks.token, token))
    .limit(1);

  const link = linkRows[0];
  if (!link) {
    return NextResponse.json(
      { error: "Tautan pembayaran tidak ditemukan." },
      { status: 404 }
    );
  }

  // Security Invariant #2: Server-side status & expiry validation
  if (link.status === "PENDING" && serverNow > link.expiresAt) {
    await db
      .update(paymentLinks)
      .set({ status: "EXPIRED", updatedAt: serverNow })
      .where(
        and(
          eq(paymentLinks.id, link.id),
          eq(paymentLinks.status, "PENDING"),
          lt(paymentLinks.expiresAt, serverNow)
        )
      );
    return NextResponse.json(
      { error: "Tautan pembayaran telah kedaluwarsa." },
      { status: 410 }
    );
  }

  const isEligiblePending =
    link.status === "PENDING" && serverNow <= link.expiresAt;
  const isEligibleReupload =
    link.status === "REJECTED" &&
    link.allowReupload &&
    serverNow <= link.expiresAt;

  if (!isEligiblePending && !isEligibleReupload) {
    if (link.status === "EXPIRED" || serverNow > link.expiresAt) {
      return NextResponse.json(
        { error: "Masa berlaku tautan pembayaran telah habis." },
        { status: 410 }
      );
    }
    return NextResponse.json(
      {
        error:
          "Tautan pembayaran tidak dapat menerima unggahan bukti pada status saat ini.",
      },
      { status: 409 }
    );
  }

  // Validate chosen payment method belongs to this link and is currently ACTIVE
  const chosenId = parsedFields.data.selectedMethodId;
  const allowedMasterIds = Array.isArray(link.allowedMethodIds)
    ? link.allowedMethodIds
    : [];
  const customMethods = link.customManualMethods ?? [];

  let methodSnapshot: MethodSnapshot | null = null;
  let chosenMasterId: string | null = null;

  const matchedCustom = customMethods.find((m) => m.id === chosenId);
  if (matchedCustom) {
    methodSnapshot = {
      methodId: matchedCustom.id,
      source: "CUSTOM_MANUAL",
      category: matchedCustom.category,
      providerName: matchedCustom.providerName,
      accountNumber: matchedCustom.accountNumber,
      accountName: matchedCustom.accountName,
      qrisStoragePath: null,
      capturedAt: serverNow.toISOString(),
    };
  } else if (allowedMasterIds.includes(chosenId)) {
    const masterRows = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, chosenId))
      .limit(1);
    const master = masterRows[0];

    if (!master) {
      return NextResponse.json(
        { error: "Metode pembayaran yang dipilih tidak ditemukan." },
        { status: 400 }
      );
    }

    if (master.isMaintenance) {
      return NextResponse.json(
        {
          error:
            master.maintenanceNote ||
            "Metode pembayaran ini sedang dalam pemeliharaan. Silakan pilih metode lain yang aktif.",
        },
        { status: 409 }
      );
    }

    chosenMasterId = master.id;
    methodSnapshot = {
      methodId: master.id,
      source: "MASTER",
      category: master.category,
      providerName: master.providerName,
      accountNumber: master.category === "QRIS" ? null : master.accountNumber,
      accountName: master.accountName,
      qrisStoragePath: master.category === "QRIS" ? master.qrisImageUrl : null,
      capturedAt: serverNow.toISOString(),
    };
  } else {
    return NextResponse.json(
      { error: "Metode pembayaran yang dipilih tidak tersedia untuk order ini." },
      { status: 400 }
    );
  }

  // Security Invariant #3: Upload directly to Private Object Storage (never local disk)
  const storagePath = `proofs/${link.id}/${crypto.randomUUID()}.${validatedImage.extension}`;
  try {
    await uploadPrivateObject({
      storagePath,
      buffer: validatedImage.buffer,
      contentType: validatedImage.mimeType,
    });
  } catch {
    return NextResponse.json(
      {
        error: "Bukti transfer gagal dikirim. Silakan coba lagi sebentar lagi.",
      },
      { status: 500 }
    );
  }

  // Atomic state transition: insert payment_proofs + flip status to VERIFYING
  try {
    const txTime = new Date();
    const result = await db.transaction(async (tx) => {
      if (chosenMasterId) {
        const [freshMaster] = await tx
          .select({ isMaintenance: paymentMethods.isMaintenance })
          .from(paymentMethods)
          .where(eq(paymentMethods.id, chosenMasterId))
          .limit(1);

        if (!freshMaster || freshMaster.isMaintenance) {
          throw new AtomicUploadAbortError(
            "Metode pembayaran ini sedang tidak tersedia. Silakan pilih metode lain.",
            409
          );
        }
      }

      const [updatedLink] = await tx
        .update(paymentLinks)
        .set({
          status: "VERIFYING",
          allowReupload: false,
          updatedAt: txTime,
        })
        .where(
          and(
            eq(paymentLinks.id, link.id),
            gte(paymentLinks.expiresAt, txTime),
            or(
              eq(paymentLinks.status, "PENDING"),
              and(
                eq(paymentLinks.status, "REJECTED"),
                eq(paymentLinks.allowReupload, true)
              )
            )
          )
        )
        .returning({ id: paymentLinks.id, status: paymentLinks.status });

      if (!updatedLink) {
        throw new AtomicUploadAbortError(
          "Status tautan berubah atau kedaluwarsa saat mengunggah bukti.",
          409
        );
      }

      const [insertedProof] = await tx
        .insert(paymentProofs)
        .values({
          paymentLinkId: link.id,
          selectedMethodSnapshot: methodSnapshot,
          storagePath,
          senderNote: parsedFields.data.senderNote.trim(),
          buyerNote: parsedFields.data.buyerNote?.trim() || null,
          uploadedAt: txTime,
        })
        .returning({
          id: paymentProofs.id,
          uploadedAt: paymentProofs.uploadedAt,
        });

      return { updatedLink, insertedProof };
    });

    return NextResponse.json(
      {
        ok: true,
        status: result.updatedLink.status,
        proofId: result.insertedProof?.id,
        uploadedAt: result.insertedProof?.uploadedAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    // Rollback orphaned private object if atomic DB transition failed
    await deletePrivateObject(storagePath);

    if (err instanceof AtomicUploadAbortError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }

    return NextResponse.json(
      { error: "Gagal memproses bukti transfer. Silakan coba lagi." },
      { status: 500 }
    );
  }
}
