import crypto from "node:crypto";
import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { paymentMethods } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth";
import { createPaymentMethodFieldsSchema } from "@/lib/validators";
import { validateUploadedImageFile } from "@/lib/upload-validation";
import {
  createSignedObjectUrl,
  deletePrivateObject,
  uploadPrivateObject,
} from "@/lib/storage";

export async function GET() {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(paymentMethods)
      .orderBy(desc(paymentMethods.createdAt));

    const methods = await Promise.all(
      rows.map(async (row) => {
        let qrisPreviewUrl: string | null = null;
        if (row.category === "QRIS" && row.qrisImageUrl) {
          try {
            qrisPreviewUrl = await createSignedObjectUrl(row.qrisImageUrl, 300);
          } catch {
            qrisPreviewUrl = null;
          }
        }
        return {
          ...row,
          qrisPreviewUrl,
        };
      })
    );

    return NextResponse.json({ methods });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal memuat metode pembayaran.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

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
      rawFields = {
        category: String(formData.get("category") ?? ""),
        providerName: String(formData.get("providerName") ?? ""),
        accountNumber: formData.get("accountNumber")
          ? String(formData.get("accountNumber"))
          : null,
        accountName: formData.get("accountName")
          ? String(formData.get("accountName"))
          : null,
        isMaintenance: formData.get("isMaintenance") === "true",
        maintenanceNote: formData.get("maintenanceNote")
          ? String(formData.get("maintenanceNote"))
          : null,
      };
    } else {
      rawFields = (await request.json()) as Record<string, unknown>;
    }
  } catch {
    return NextResponse.json(
      { error: "Payload request tidak valid." },
      { status: 400 }
    );
  }

  const parsed = createPaymentMethodFieldsSchema.safeParse(rawFields);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Input metode tidak valid.",
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const defaultProviderByCategory =
    data.category === "QRIS"
      ? "QRIS"
      : data.category === "BANK"
        ? "Transfer Bank"
        : "E-Wallet";
  const resolvedProviderName =
    data.providerName.trim() || defaultProviderByCategory;
  let uploadedStoragePath: string | null = null;

  if (data.category === "QRIS" && qrisFile) {
    const validated = await validateUploadedImageFile(qrisFile);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const storagePath = `qris/${crypto.randomUUID()}.${validated.extension}`;
    try {
      uploadedStoragePath = await uploadPrivateObject({
        storagePath,
        buffer: validated.buffer,
        contentType: validated.mimeType,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Gagal mengunggah gambar QRIS ke private storage.",
        },
        { status: 500 }
      );
    }
  }

  try {
    const db = getDb();
    const now = new Date();

    const [created] = await db
      .insert(paymentMethods)
      .values({
        category: data.category,
        providerName: resolvedProviderName,
        accountNumber:
          data.category === "QRIS" ? null : (data.accountNumber?.trim() || null),
        accountName: data.accountName?.trim() || null,
        qrisImageUrl: uploadedStoragePath,
        isMaintenance: data.isMaintenance,
        maintenanceNote: data.maintenanceNote?.trim() || null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!created) {
      if (uploadedStoragePath) {
        await deletePrivateObject(uploadedStoragePath);
      }
      return NextResponse.json(
        { error: "Gagal menyimpan metode pembayaran." },
        { status: 500 }
      );
    }

    let qrisPreviewUrl: string | null = null;
    if (created.qrisImageUrl) {
      try {
        qrisPreviewUrl = await createSignedObjectUrl(created.qrisImageUrl, 300);
      } catch {
        qrisPreviewUrl = null;
      }
    }

    return NextResponse.json(
      { method: { ...created, qrisPreviewUrl } },
      { status: 201 }
    );
  } catch (err) {
    if (uploadedStoragePath) {
      await deletePrivateObject(uploadedStoragePath);
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan metode pembayaran.",
      },
      { status: 500 }
    );
  }
}
