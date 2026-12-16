import type {
  CustomManualMethod,
  MethodSnapshot,
  PaymentLinkStatus,
  PaymentMethodCategory,
  ThemeId,
  ThemeMode,
} from "@/db/schema";

export interface AdminPaymentMethodDTO {
  id: string;
  category: PaymentMethodCategory;
  providerName: string;
  accountNumber: string | null;
  accountName: string | null;
  qrisImageUrl: string | null;
  qrisPreviewUrl: string | null;
  isMaintenance: boolean;
  maintenanceNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProofDTO {
  id: string;
  paymentLinkId: string;
  selectedMethodSnapshot: MethodSnapshot;
  storagePath: string;
  senderNote: string | null;
  buyerNote: string | null;
  adminNote: string | null;
  uploadedAt: string;
  reviewedAt: string | null;
  signedUrl: string | null;
}

export interface AdminPaymentLinkDTO {
  id: string;
  token: string;
  productName: string;
  productType: string;
  description: string;
  price: number;
  tnc: string;
  deliveryContent: string;
  deliveryFile: {
    fileName: string;
    contentType: string;
    size: number;
  } | null;
  allowedMethodIds: string[];
  customManualMethods: CustomManualMethod[] | null;
  status: PaymentLinkStatus;
  allowReupload: boolean;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  proofs: AdminProofDTO[];
}

export interface AdminStoreSettingsDTO {
  storeName: string;
  storeTagline: string | null;
  supportContact: string | null;
  themeId: ThemeId;
  themeMode: ThemeMode;
}

export interface AdminHealthDTO {
  database: { ok: boolean; error?: string };
  storage: {
    ok: boolean;
    provider?: "vercel-blob" | "supabase" | null;
    bucket: string;
    error?: string;
  };
  redis: { ok: boolean; mode: "upstash" | "memory-fallback" };
  auth: { ok: boolean };
}
