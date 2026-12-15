import type { PaymentLinkStatus } from "@/db/schema";

export const VALID_STATUS_FILTERS = [
  "ALL",
  "PENDING",
  "VERIFYING",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
] as const;

export type StatusFilter = (typeof VALID_STATUS_FILTERS)[number];

export const DELETABLE_HISTORY_STATUSES: readonly PaymentLinkStatus[] = [
  "APPROVED",
  "REJECTED",
  "EXPIRED",
] as const;

export function canApproveFromStatus(status: PaymentLinkStatus): boolean {
  return status === "VERIFYING";
}

export function canRejectFromStatus(status: PaymentLinkStatus): boolean {
  return status === "VERIFYING";
}

export function canExtendFromStatus(status: PaymentLinkStatus): boolean {
  return status === "PENDING" || status === "EXPIRED";
}

export function canDeleteFromStatus(status: PaymentLinkStatus): boolean {
  return (
    status === "APPROVED" || status === "REJECTED" || status === "EXPIRED"
  );
}

export function canUploadProofForLink(params: {
  status: PaymentLinkStatus;
  allowReupload: boolean;
  expiresAt: Date;
  serverNow: Date;
}): boolean {
  const withinWindow = params.serverNow.getTime() <= params.expiresAt.getTime();
  if (!withinWindow) return false;
  if (params.status === "PENDING") return true;
  if (params.status === "REJECTED" && params.allowReupload) return true;
  return false;
}
