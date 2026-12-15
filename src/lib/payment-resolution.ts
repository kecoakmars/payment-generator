import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { getDb } from "@/db";
import {
  paymentLinks,
  paymentMethods,
  paymentProofs,
  type CustomManualMethod,
  type PaymentLinkRecord,
  type PaymentLinkStatus,
  type PaymentMethodCategory,
  type PaymentMethodRecord,
} from "@/db/schema";
import { createSignedObjectUrl } from "@/lib/storage";

export interface CustomerActiveMethod {
  id: string;
  source: "MASTER" | "CUSTOM_MANUAL";
  category: PaymentMethodCategory;
  providerName: string;
  isMaintenance: false;
  selectable: true;
  maintenanceNote: null;
  accountNumber: string | null;
  accountName: string | null;
  qrisSignedUrl: string | null;
}

export interface CustomerMaintenanceMethod {
  id: string;
  source: "MASTER";
  category: PaymentMethodCategory;
  providerName: string;
  isMaintenance: true;
  selectable: false;
  maintenanceNote: string;
  accountNumber: null;
  accountName: null;
  qrisSignedUrl: null;
}

export type CustomerResolvedMethod =
  | CustomerActiveMethod
  | CustomerMaintenanceMethod;

interface CustomerBasePayload {
  token: string;
  productName: string;
  productType: string;
  description: string;
  price: number;
  tnc: string;
  expiresAt: string;
  serverTime: string;
  createdAt: string;
  methods: CustomerResolvedMethod[];
  canUploadProof: boolean;
  latestProofSummary: {
    providerName: string;
    category: PaymentMethodCategory;
    uploadedAt: string;
    adminNote: string | null;
    reviewedAt: string | null;
  } | null;
}

export interface CustomerDeliveryFileInfo {
  fileName: string;
  contentType: string;
  size: number;
  downloadUrl: string;
}

export interface CustomerApprovedPayload extends CustomerBasePayload {
  status: "APPROVED";
  deliveryContent: string;
  deliveryFile: CustomerDeliveryFileInfo | null;
}

export interface CustomerLockedPayload extends CustomerBasePayload {
  status: Exclude<PaymentLinkStatus, "APPROVED">;
  deliveryContent?: never;
  deliveryFile?: never;
}

export type CustomerPaymentLinkPayload =
  | CustomerApprovedPayload
  | CustomerLockedPayload;

export const TOKEN_REGEX = /^[A-Za-z0-9_-]{8,64}$/;

export function isValidTokenFormat(token: string): boolean {
  return TOKEN_REGEX.test(token);
}

/**
 * Pure serializer enforcing Security Invariant #1 (Zero Data Leakage) and
 * Security Invariant #2 (Server-Side Authority).
 * NEVER attaches `deliveryContent` or `deliveryFile` unless status === 'APPROVED'.
 */
export function buildCustomerLinkPayload(params: {
  link: PaymentLinkRecord;
  effectiveStatus: PaymentLinkStatus;
  serverNow: Date;
  methods: CustomerResolvedMethod[];
  latestProofSummary: CustomerBasePayload["latestProofSummary"];
}): CustomerPaymentLinkPayload {
  const { link, effectiveStatus, serverNow, methods, latestProofSummary } =
    params;

  const isWithinWindow = serverNow.getTime() <= link.expiresAt.getTime();
  const canUploadProof =
    (effectiveStatus === "PENDING" && isWithinWindow) ||
    (effectiveStatus === "REJECTED" && link.allowReupload && isWithinWindow);

  const base: CustomerBasePayload = {
    token: link.token,
    productName: link.productName,
    productType: link.productType,
    description: link.description,
    price: link.price,
    tnc: link.tnc,
    expiresAt: link.expiresAt.toISOString(),
    serverTime: serverNow.toISOString(),
    createdAt: link.createdAt.toISOString(),
    methods,
    canUploadProof,
    latestProofSummary,
  };

  // Security Invariant #1: Exclusive server-side unlock ONLY when APPROVED
  if (effectiveStatus === "APPROVED") {
    return {
      ...base,
      status: "APPROVED",
      deliveryContent: link.deliveryContent,
      deliveryFile: link.deliveryFile
        ? {
            fileName: link.deliveryFile.fileName,
            contentType: link.deliveryFile.contentType,
            size: link.deliveryFile.size,
            downloadUrl: `/api/pay/${link.token}/delivery`,
          }
        : null,
    };
  }

  return {
    ...base,
    status: effectiveStatus,
  };
}

/**
 * Resolves live master methods + one-time custom manual methods.
 * Strips transfer credentials and QRIS URLs whenever isMaintenance === true.
 */
export async function resolveCustomerMethods(params: {
  masterMethods: PaymentMethodRecord[];
  customManualMethods: CustomManualMethod[] | null;
  includeQrisSignedUrls: boolean;
  signUrl?: (path: string, ttlSec: number) => Promise<string | null>;
}): Promise<CustomerResolvedMethod[]> {
  const {
    masterMethods,
    customManualMethods,
    includeQrisSignedUrls,
    signUrl = createSignedObjectUrl,
  } = params;

  const resolvedMasters: CustomerResolvedMethod[] = await Promise.all(
    masterMethods.map(async (m): Promise<CustomerResolvedMethod> => {
      if (m.isMaintenance) {
        return {
          id: m.id,
          source: "MASTER",
          category: m.category,
          providerName: m.providerName,
          isMaintenance: true,
          selectable: false,
          maintenanceNote:
            m.maintenanceNote?.trim() ||
            "Metode pembayaran ini sedang dalam pemeliharaan sementara.",
          accountNumber: null,
          accountName: null,
          qrisSignedUrl: null,
        };
      }

      let qrisSignedUrl: string | null = null;
      if (includeQrisSignedUrls && m.category === "QRIS" && m.qrisImageUrl) {
        try {
          qrisSignedUrl = await signUrl(m.qrisImageUrl, 300);
        } catch {
          qrisSignedUrl = null;
        }
      }

      return {
        id: m.id,
        source: "MASTER",
        category: m.category,
        providerName: m.providerName,
        isMaintenance: false,
        selectable: true,
        maintenanceNote: null,
        accountNumber: m.category === "QRIS" ? null : m.accountNumber,
        accountName: m.accountName,
        qrisSignedUrl,
      };
    })
  );

  const resolvedManuals: CustomerActiveMethod[] = (
    customManualMethods ?? []
  ).map((cm) => ({
    id: cm.id,
    source: "CUSTOM_MANUAL",
    category: cm.category,
    providerName: cm.providerName,
    isMaintenance: false,
    selectable: true,
    maintenanceNote: null,
    accountNumber: cm.accountNumber,
    accountName: cm.accountName,
    qrisSignedUrl: null,
  }));

  return [...resolvedMasters, ...resolvedManuals];
}

export async function resolvePaymentLinkByToken(
  token: string
): Promise<CustomerPaymentLinkPayload | null> {
  if (!isValidTokenFormat(token)) {
    return null;
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(paymentLinks)
    .where(eq(paymentLinks.token, token))
    .limit(1);

  const link = rows[0];
  if (!link) {
    return null;
  }

  const serverNow = new Date();
  let effectiveStatus: PaymentLinkStatus = link.status;

  // Security Invariant #2: Server-side timeout enforcement
  if (
    effectiveStatus === "PENDING" &&
    serverNow.getTime() > link.expiresAt.getTime()
  ) {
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
    effectiveStatus = "EXPIRED";
  }

  const allowedIds = Array.isArray(link.allowedMethodIds)
    ? link.allowedMethodIds
    : [];

  const canUploadWindow =
    (effectiveStatus === "PENDING" &&
      serverNow.getTime() <= link.expiresAt.getTime()) ||
    (effectiveStatus === "REJECTED" &&
      link.allowReupload &&
      serverNow.getTime() <= link.expiresAt.getTime());

  const [masterRows, latestProofRows] = await Promise.all([
    allowedIds.length > 0
      ? db
          .select()
          .from(paymentMethods)
          .where(inArray(paymentMethods.id, allowedIds))
      : Promise.resolve([] as PaymentMethodRecord[]),
    db
      .select({
        selectedMethodSnapshot: paymentProofs.selectedMethodSnapshot,
        uploadedAt: paymentProofs.uploadedAt,
        adminNote: paymentProofs.adminNote,
        reviewedAt: paymentProofs.reviewedAt,
      })
      .from(paymentProofs)
      .where(eq(paymentProofs.paymentLinkId, link.id))
      .orderBy(desc(paymentProofs.uploadedAt))
      .limit(1),
  ]);

  // Preserve admin-selected order for master methods
  const masterMap = new Map(masterRows.map((m) => [m.id, m]));
  const orderedMasters = allowedIds
    .map((id) => masterMap.get(id))
    .filter((m): m is PaymentMethodRecord => Boolean(m));

  const methods = await resolveCustomerMethods({
    masterMethods: orderedMasters,
    customManualMethods: link.customManualMethods,
    includeQrisSignedUrls: canUploadWindow,
  });

  const latest = latestProofRows[0];
  const latestProofSummary = latest
    ? {
        providerName: latest.selectedMethodSnapshot.providerName,
        category: latest.selectedMethodSnapshot.category,
        uploadedAt: latest.uploadedAt.toISOString(),
        adminNote: latest.adminNote,
        reviewedAt: latest.reviewedAt ? latest.reviewedAt.toISOString() : null,
      }
    : null;

  return buildCustomerLinkPayload({
    link,
    effectiveStatus,
    serverNow,
    methods,
    latestProofSummary,
  });
}
