export function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCountdown(remainingMs: number): string {
  const clamped = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatDateTimeId(
  isoOrDate: string | Date | null | undefined
): string {
  if (!isoOrDate) return "—";
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

export const PAYMENT_LINK_TTL_MINUTES = 15;
export const MIN_PAYMENT_DURATION_MINUTES = 1;
export const MAX_PAYMENT_DURATION_MINUTES = 10080; // 7 days

export const PAYMENT_DURATION_PRESETS = [
  { minutes: 15, label: "15 Menit" },
  { minutes: 30, label: "30 Menit" },
  { minutes: 60, label: "1 Jam" },
  { minutes: 180, label: "3 Jam" },
  { minutes: 360, label: "6 Jam" },
  { minutes: 720, label: "12 Jam" },
  { minutes: 1440, label: "24 Jam" },
] as const;

export function formatDurationLabel(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return `${PAYMENT_LINK_TTL_MINUTES} Menit`;
  }
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "24 Jam" : `${days} Hari`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    return `${minutes / 60} Jam`;
  }
  return `${minutes} Menit`;
}

export function computeExpiryFromNow(
  now: Date = new Date(),
  durationMinutes: number = PAYMENT_LINK_TTL_MINUTES
): Date {
  const safeMinutes = Math.min(
    Math.max(Math.round(durationMinutes), MIN_PAYMENT_DURATION_MINUTES),
    MAX_PAYMENT_DURATION_MINUTES
  );
  return new Date(now.getTime() + safeMinutes * 60 * 1000);
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
