import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentMethods } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import {
  updatePaymentMethodFieldsSchema,
  uuidSchema,
} from "@/lib/validators";
import { validateUploadedImageFile } from "@/lib/upload-validation";
import {
  createSignedObjectUrl,
  deletePrivateObject,
  uploadPrivateObject,
} from "@/lib/storage";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID metode tidak valid." }, { status: 400 });
  }

  let rawFields: Record<string, unknown>;
  let qrisFile: File | null = null;
  const contentType = request.headers.get("content-type") || "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const maybeFile = formData.get("qrisImage");
      if (maybeFile instanceof File && maybeFile.size > 0) {
        qrisFile = maybeFile;
      }
      rawFields = {};
      if (formData.has("category"))
        rawFields.category = String(formData.get("category"));
      if (formData.has("providerName"))
        rawFields.providerName = String(formData.get("providerName"));
      if (formData.has("accountNumber"))
        rawFields.accountNumber = String(formData.get("accountNumber")) || null;
      if (formData.has("accountName"))
        rawFields.accountName = String(formData.get("accountName")) || null;
      if (formData.has("isMaintenance"))
        rawFields.isMaintenance = formData.get("isMaintenance") === "true";
      if (formData.has("maintenanceNote"))
        rawFields.maintenanceNote =
          String(formData.get("maintenanceNote")) || null;
    } else {
      rawFields = (await request.json()) as Record<string, unknown>;
    }
  } catch {
    return NextResponse.json(
      { error: "Payload request tidak valid." },
      { status: 400 }
    );
  }

  const parsed = updatePaymentMethodFieldsSchema.safeParse(rawFields);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Input update tidak valid.",
      },
      { status: 400 }
    );
  }

  try {
    const db = getDb();
    const existingRows = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, id))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      return NextResponse.json(
        { error: "Metode pembayaran tidak ditemukan." },
        { status: 404 }
      );
    }

    const nextCategory = parsed.data.category ?? existing.category;
    let newStoragePath: string | null = null;

    if (qrisFile) {
      const validated = await validateUploadedImageFile(qrisFile);
      if (!validated.ok) {
        return NextResponse.json({ error: validated.error }, { status: 400 });
      }
      const path = `qris/${crypto.randomUUID()}.${validated.extension}`;
      newStoragePath = await uploadPrivateObject({
        storagePath: path,
        buffer: validated.buffer,
        contentType: validated.mimeType,
      });
    }

    const nextAccountNumber =
      parsed.data.accountNumber !== undefined
        ? parsed.data.accountNumber
        : existing.accountNumber;
    const nextAccountName =
      parsed.data.accountName !== undefined
        ? parsed.data.accountName
        : existing.accountName;

    if (
      (nextCategory === "BANK" || nextCategory === "EWALLET") &&
      (!nextAccountNumber || !nextAccountName)
    ) {
      if (newStoragePath) await deletePrivateObject(newStoragePath);
      return NextResponse.json(
        { error: "Nomor rekening dan nama pemilik wajib diisi untuk BANK/EWALLET." },
        { status: 400 }
      );
    }

    const nextQrisPath =
      nextCategory === "QRIS"
        ? (newStoragePath ?? existing.qrisImageUrl)
        : null;

    const [updated] = await db
      .update(paymentMethods)
      .set({
        category: nextCategory,
        providerName: parsed.data.providerName ?? existing.providerName,
        accountNumber: nextCategory === "QRIS" ? null : nextAccountNumber,
        accountName: nextAccountName,
        qrisImageUrl: nextQrisPath,
        isMaintenance: parsed.data.isMaintenance ?? existing.isMaintenance,
        maintenanceNote:
          parsed.data.maintenanceNote !== undefined
            ? parsed.data.maintenanceNote
            : existing.maintenanceNote,
        updatedAt: new Date(),
      })
      .where(eq(paymentMethods.id, id))
      .returning();

    if (
      existing.qrisImageUrl &&
      existing.qrisImageUrl !== nextQrisPath
    ) {
      await deletePrivateObject(existing.qrisImageUrl);
    }

    let qrisPreviewUrl: string | null = null;
    if (updated?.qrisImageUrl) {
      try {
        qrisPreviewUrl = await createSignedObjectUrl(updated.qrisImageUrl, 300);
      } catch {
        qrisPreviewUrl = null;
      }
    }

    return NextResponse.json({
      method: updated ? { ...updated, qrisPreviewUrl } : null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memperbarui metode pembayaran.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID metode tidak valid." }, { status: 400 });
  }

  try {
    const db = getDb();
    const [deleted] = await db
      .delete(paymentMethods)
      .where(eq(paymentMethods.id, id))
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { error: "Metode pembayaran tidak ditemukan." },
        { status: 404 }
      );
    }

    if (deleted.qrisImageUrl) {
      await deletePrivateObject(deleted.qrisImageUrl);
    }

    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghapus metode pembayaran.",
      },
      { status: 500 }
    );
  }
}
