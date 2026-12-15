import { z } from "zod";
import { THEME_IDS, THEME_MODES } from "@/config/themes";

export const uuidSchema = z.string().uuid("ID tidak valid.");

export const paymentMethodCategorySchema = z.enum(["QRIS", "BANK", "EWALLET"]);

export const createPaymentMethodFieldsSchema = z
  .object({
    category: paymentMethodCategorySchema,
    providerName: z
      .string()
      .trim()
      .min(2, "Nama penyedia minimal 2 karakter.")
      .max(120, "Nama penyedia maksimal 120 karakter."),
    accountNumber: z
      .string()
      .trim()
      .max(120, "Nomor rekening/akun maksimal 120 karakter.")
      .optional()
      .nullable(),
    accountName: z
      .string()
      .trim()
      .max(160, "Nama pemilik rekening maksimal 160 karakter.")
      .optional()
      .nullable(),
    isMaintenance: z.boolean().optional().default(false),
    maintenanceNote: z
      .string()
      .trim()
      .max(300, "Catatan maintenance maksimal 300 karakter.")
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.category === "BANK" || data.category === "EWALLET") {
      if (!data.accountNumber || data.accountNumber.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["accountNumber"],
          message: "Nomor rekening / nomor e-wallet wajib diisi.",
        });
      }
      if (!data.accountName || data.accountName.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["accountName"],
          message: "Nama pemilik rekening / akun wajib diisi.",
        });
      }
    }
  });

export const updatePaymentMethodFieldsSchema = z.object({
  category: paymentMethodCategorySchema.optional(),
  providerName: z
    .string()
    .trim()
    .min(2, "Nama penyedia minimal 2 karakter.")
    .max(120)
    .optional(),
  accountNumber: z.string().trim().max(120).optional().nullable(),
  accountName: z.string().trim().max(160).optional().nullable(),
  isMaintenance: z.boolean().optional(),
  maintenanceNote: z.string().trim().max(300).optional().nullable(),
});

export const toggleMaintenanceSchema = z.object({
  isMaintenance: z.boolean(),
  maintenanceNote: z
    .string()
    .trim()
    .max(300, "Catatan maintenance maksimal 300 karakter.")
    .optional()
    .nullable(),
});

export const customManualMethodInputSchema = z.object({
  category: z.enum(["BANK", "EWALLET"]),
  providerName: z
    .string()
    .trim()
    .min(2, "Nama bank/e-wallet manual minimal 2 karakter.")
    .max(120),
  accountNumber: z
    .string()
    .trim()
    .min(3, "Nomor rekening/akun manual minimal 3 karakter.")
    .max(120),
  accountName: z
    .string()
    .trim()
    .min(2, "Nama pemilik rekening manual minimal 2 karakter.")
    .max(160),
});

export const createPaymentLinkSchema = z.object({
  productName: z
    .string()
    .trim()
    .min(2, "Nama produk minimal 2 karakter.")
    .max(180, "Nama produk maksimal 180 karakter."),
  productType: z
    .string()
    .trim()
    .min(2, "Jenis produk minimal 2 karakter.")
    .max(100, "Jenis produk maksimal 100 karakter."),
  description: z
    .string()
    .trim()
    .min(2, "Deskripsi produk wajib diisi.")
    .max(4000, "Deskripsi maksimal 4000 karakter."),
  price: z.coerce
    .number()
    .int("Harga harus bilangan bulat (Rupiah).")
    .positive("Harga harus lebih dari 0.")
    .max(1_000_000_000, "Harga melebihi batas maksimal."),
  tnc: z
    .string()
    .trim()
    .min(2, "Syarat & Ketentuan wajib diisi.")
    .max(4000, "Syarat & Ketentuan maksimal 4000 karakter."),
  deliveryContent: z
    .string()
    .trim()
    .min(1, "Konten pengiriman (delivery content) wajib diisi.")
    .max(20000, "Konten pengiriman maksimal 20000 karakter."),
  allowedMethodIds: z
    .array(z.string().uuid("ID metode pembayaran tidak valid."))
    .max(30)
    .default([]),
  customManualMethods: z
    .array(customManualMethodInputSchema)
    .max(10)
    .optional()
    .nullable(),
});

export const updateStoreSettingsSchema = z.object({
  storeName: z
    .string()
    .trim()
    .min(2, "Nama toko minimal 2 karakter.")
    .max(120, "Nama toko maksimal 120 karakter."),
  storeTagline: z
    .string()
    .trim()
    .max(240, "Tagline maksimal 240 karakter.")
    .optional()
    .nullable(),
  supportContact: z
    .string()
    .trim()
    .max(240, "Kontak support maksimal 240 karakter.")
    .optional()
    .nullable(),
  themeId: z.enum(THEME_IDS as [string, ...string[]]),
  themeMode: z.enum(THEME_MODES as [string, ...string[]]),
});

export const rejectDecisionSchema = z.object({
  adminNote: z
    .string()
    .trim()
    .min(3, "Catatan penolakan wajib diisi minimal 3 karakter.")
    .max(1000, "Catatan penolakan maksimal 1000 karakter."),
  allowReupload: z.boolean().optional().default(false),
});

export const proofUploadFieldsSchema = z.object({
  selectedMethodId: z
    .string()
    .trim()
    .min(1, "Metode pembayaran wajib dipilih.")
    .max(80),
  senderNote: z
    .string()
    .trim()
    .max(500, "Catatan pengirim maksimal 500 karakter.")
    .optional()
    .nullable(),
});

/**
 * Pure server rule for Module 2:
 * Link creation MUST be rejected unless at least ONE selected method is ACTIVE
 * (either a live master method with isMaintenance === false, or a custom manual method).
 */
export function hasAtLeastOneActiveMethod(params: {
  liveSelectedMasterMethods: Array<{ id: string; isMaintenance: boolean }>;
  customManualMethods: Array<unknown> | null | undefined;
}): boolean {
  const activeMasterCount = params.liveSelectedMasterMethods.filter(
    (m) => !m.isMaintenance
  ).length;
  const customCount = params.customManualMethods?.length ?? 0;
  return activeMasterCount + customCount >= 1;
}
