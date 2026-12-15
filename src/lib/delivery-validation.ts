/**
 * Strict server-side validation for admin-uploaded private digital delivery files.
 * Enforces <= 4 MB (Vercel Serverless body safe margin), rejects executable/HTML/SVG
 * payloads, validates binary magic bytes where applicable, and sanitizes filenames.
 */

export const MAX_DELIVERY_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

interface AllowedDeliverySpec {
  mimeType: string;
  checkMagic?: (buf: Buffer) => boolean;
}

const isZipMagic = (buf: Buffer) =>
  buf.length >= 4 &&
  buf[0] === 0x50 &&
  buf[1] === 0x4b &&
  (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);

const isPdfMagic = (buf: Buffer) =>
  buf.length >= 5 &&
  buf[0] === 0x25 &&
  buf[1] === 0x50 &&
  buf[2] === 0x44 &&
  buf[3] === 0x46 &&
  buf[4] === 0x2d; // %PDF-

const isJpegMagic = (buf: Buffer) =>
  buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

const isPngMagic = (buf: Buffer) =>
  buf.length >= 8 &&
  buf[0] === 0x89 &&
  buf[1] === 0x50 &&
  buf[2] === 0x4e &&
  buf[3] === 0x47 &&
  buf[4] === 0x0d &&
  buf[5] === 0x0a &&
  buf[6] === 0x1a &&
  buf[7] === 0x0a;

const isWebpMagic = (buf: Buffer) =>
  buf.length >= 12 &&
  buf[0] === 0x52 &&
  buf[1] === 0x49 &&
  buf[2] === 0x46 &&
  buf[3] === 0x46 &&
  buf[8] === 0x57 &&
  buf[9] === 0x45 &&
  buf[10] === 0x42 &&
  buf[11] === 0x50;

const isRarMagic = (buf: Buffer) =>
  buf.length >= 7 &&
  buf[0] === 0x52 &&
  buf[1] === 0x61 &&
  buf[2] === 0x72 &&
  buf[3] === 0x21 &&
  buf[4] === 0x1a &&
  buf[5] === 0x07;

const is7zMagic = (buf: Buffer) =>
  buf.length >= 6 &&
  buf[0] === 0x37 &&
  buf[1] === 0x7a &&
  buf[2] === 0xbc &&
  buf[3] === 0xaf &&
  buf[4] === 0x27 &&
  buf[5] === 0x1c;

const isGzipMagic = (buf: Buffer) =>
  buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;

const isSafePlainText = (buf: Buffer) => {
  const sample = buf
    .subarray(0, Math.min(buf.length, 512))
    .toString("utf8")
    .trimStart()
    .toLowerCase();
  if (
    sample.startsWith("<svg") ||
    sample.startsWith("<!doctype html") ||
    sample.startsWith("<html") ||
    sample.startsWith("<script")
  ) {
    return false;
  }
  return true;
};

const ALLOWED_DELIVERY_EXTENSIONS: Record<string, AllowedDeliverySpec> = {
  pdf: { mimeType: "application/pdf", checkMagic: isPdfMagic },
  zip: { mimeType: "application/zip", checkMagic: isZipMagic },
  rar: { mimeType: "application/vnd.rar", checkMagic: isRarMagic },
  "7z": { mimeType: "application/x-7z-compressed", checkMagic: is7zMagic },
  gz: { mimeType: "application/gzip", checkMagic: isGzipMagic },
  tgz: { mimeType: "application/gzip", checkMagic: isGzipMagic },
  jpg: { mimeType: "image/jpeg", checkMagic: isJpegMagic },
  jpeg: { mimeType: "image/jpeg", checkMagic: isJpegMagic },
  png: { mimeType: "image/png", checkMagic: isPngMagic },
  webp: { mimeType: "image/webp", checkMagic: isWebpMagic },
  docx: {
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    checkMagic: isZipMagic,
  },
  xlsx: {
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    checkMagic: isZipMagic,
  },
  pptx: {
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    checkMagic: isZipMagic,
  },
  txt: { mimeType: "text/plain; charset=utf-8", checkMagic: isSafePlainText },
  csv: { mimeType: "text/csv; charset=utf-8", checkMagic: isSafePlainText },
  json: {
    mimeType: "application/json; charset=utf-8",
    checkMagic: isSafePlainText,
  },
  md: { mimeType: "text/markdown; charset=utf-8", checkMagic: isSafePlainText },
  mp3: { mimeType: "audio/mpeg" },
  wav: { mimeType: "audio/wav" },
};

export const DELIVERY_FILE_ACCEPT_ATTR = Object.keys(
  ALLOWED_DELIVERY_EXTENSIONS
)
  .map((ext) => `.${ext}`)
  .join(",");

export function sanitizeDeliveryFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? "product-file";
  const cleaned = base
    .replace(/[\x00-\x1f\x7f"<>:|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "product-file";
  return cleaned.length > 140 ? cleaned.slice(0, 140) : cleaned;
}

export type DeliveryFileValidationResult =
  | {
      ok: true;
      fileName: string;
      extension: string;
      contentType: string;
      size: number;
      buffer: Buffer;
    }
  | { ok: false; error: string };

export function validateDeliveryFileBuffer(
  buffer: Buffer,
  rawFileName: string
): DeliveryFileValidationResult {
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "File pengiriman kosong." };
  }

  if (buffer.length > MAX_DELIVERY_FILE_BYTES) {
    return {
      ok: false,
      error:
        "Ukuran file pengiriman melebihi batas 4 MB. Untuk file lebih besar, gunakan link eksternal pada mode Teks.",
    };
  }

  const safeName = sanitizeDeliveryFileName(rawFileName);
  const dotIdx = safeName.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === safeName.length - 1) {
    return {
      ok: false,
      error: "File pengiriman wajib memiliki ekstensi yang valid (misal .pdf, .zip, .txt).",
    };
  }

  const ext = safeName.slice(dotIdx + 1).toLowerCase();
  const spec = ALLOWED_DELIVERY_EXTENSIONS[ext];
  if (!spec) {
    return {
      ok: false,
      error: `Format file .${ext} tidak didukung. Format yang diizinkan: PDF, ZIP, RAR, 7Z, DOCX, XLSX, PPTX, JPG, PNG, WebP, TXT, CSV, JSON, MD, MP3, WAV.`,
    };
  }

  if (spec.checkMagic && !spec.checkMagic(buffer)) {
    return {
      ok: false,
      error: `Isi file tidak cocok dengan format .${ext} yang asli atau mengandung markup berbahaya.`,
    };
  }

  return {
    ok: true,
    fileName: safeName,
    extension: ext,
    contentType: spec.mimeType,
    size: buffer.length,
    buffer,
  };
}

export async function validateUploadedDeliveryFile(
  file: File
): Promise<DeliveryFileValidationResult> {
  if (!file || typeof file.arrayBuffer !== "function") {
    return { ok: false, error: "File pengiriman tidak valid." };
  }
  if (file.size === 0) {
    return { ok: false, error: "File pengiriman kosong." };
  }
  if (file.size > MAX_DELIVERY_FILE_BYTES) {
    return {
      ok: false,
      error:
        "Ukuran file pengiriman melebihi batas 4 MB. Untuk file lebih besar, gunakan link eksternal pada mode Teks.",
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  return validateDeliveryFileBuffer(buffer, file.name || "delivery-file");
}
