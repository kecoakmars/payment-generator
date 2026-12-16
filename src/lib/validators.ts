import { z } from "zod";
import { THEME_IDS, THEME_MODES } from "@/config/themes";

export const uuidSchema = z.string().uuid("ID tidak valid.");

export const paymentMethodCategorySchema = z.enum(["QRIS", "BANK", "EWALLET"]);

export const createPaymentMethodFieldsSchema = z.object({
  category: paymentMethodCategorySchema,
  providerName: z
    .string()
    .trim()
    .max(120, "Nama penyedia maksimal 120 karakter.")
    .optional()
    .default(""),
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
});

export const updatePaymentMethodFieldsSchema = z.object({
  category: paymentMethodCategorySchema.optional(),
  providerName: z.string().trim().max(120).optional(),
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
  providerName: z.string().trim().max(120).optional().default(""),
  accountNumber: z.string().trim().max(120).optional().default(""),
  accountName: z.string().trim().max(160).optional().default(""),
});

export const createPaymentLinkSchema = z.object({
  productName: z
    .string()
    .trim()
    .max(180, "Nama produk maksimal 180 karakter.")
    .optional()
    .default(""),
  productType: z
    .string()
    .trim()
    .max(100, "Jenis produk maksimal 100 karakter.")
    .optional()
    .default(""),
  description: z
    .string()
    .trim()
    .max(4000, "Deskripsi maksimal 4000 karakter.")
    .optional()
    .default(""),
  price: z.coerce
    .number()
    .int("Harga harus bilangan bulat (Rupiah).")
    .positive("Harga wajib diisi dan lebih dari 0.")
    .max(1_000_000_000, "Harga melebihi batas maksimal."),
  durationMinutes: z.coerce
    .number()
    .int("Durasi pembayaran harus bilangan bulat (menit).")
    .min(1, "Durasi pembayaran minimal 1 menit.")
    .max(10080, "Durasi pembayaran maksimal 7 hari (10.080 menit).")
    .optional()
    .default(15),
  tnc: z
    .string()
    .trim()
    .max(4000, "Syarat & Ketentuan maksimal 4000 karakter.")
    .optional()
    .default(""),
  deliveryContent: z
    .string()
    .trim()
    .max(20000, "Konten pengiriman maksimal 20000 karakter.")
    .optional()
    .default(""),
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
    .max(120, "Nama toko maksimal 120 karakter.")
    .optional()
    .default(""),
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
    .max(1000, "Catatan penolakan maksimal 1000 karakter.")
    .optional()
    .nullable()
    .default(""),
  allowReupload: z.boolean().optional().default(false),
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WHATSAPP_REGEX = /^\+?[0-9\s\-()]{8,20}$/;

export function isValidBuyerContact(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (EMAIL_REGEX.test(trimmed)) return true;
  if (WHATSAPP_REGEX.test(trimmed)) {
    const digitsOnly = trimmed.replace(/\D/g, "");
    return digitsOnly.length >= 8 && digitsOnly.length <= 16;
  }
  return false;
}

export const proofUploadFieldsSchema = z.object({
  selectedMethodId: z
    .string()
    .trim()
    .min(1, "Metode pembayaran wajib dipilih.")
    .max(80),
  senderNote: z
    .string()
    .trim()
    .min(1, "No. WhatsApp atau Email pembeli wajib diisi.")
    .max(200, "No. WhatsApp / Email maksimal 200 karakter.")
    .refine(isValidBuyerContact, {
      message:
        "Masukkan nomor WhatsApp yang valid (minimal 8 digit) atau alamat Email yang benar.",
    }),
  buyerNote: z
    .string()
    .trim()
    .max(500, "Catatan pembeli maksimal 500 karakter.")
    .optional()
    .nullable()
    .default(""),
});

export const saveGeneratorDefaultsSchema = z.object({
  productName: z.string().trim().max(180).optional().default(""),
  productType: z.string().trim().max(100).optional().default(""),
  description: z.string().trim().max(4000).optional().default(""),
  price: z
    .union([
      z.null(),
      z.literal(""),
      z.coerce.number().int().positive().max(1_000_000_000),
    ])
    .optional()
    .transform((v) => (typeof v === "number" ? v : null)),
  durationMinutes: z.coerce
    .number()
    .int()
    .min(1)
    .max(10080)
    .optional()
    .default(15),
  tnc: z.string().trim().max(4000).optional().default(""),
  deliveryContent: z.string().trim().max(20000).optional().default(""),
  allowedMethodIds: z.array(z.string().uuid()).max(30).optional().default([]),
  customManualMethods: z
    .array(customManualMethodInputSchema)
    .max(10)
    .optional()
    .default([]),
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
