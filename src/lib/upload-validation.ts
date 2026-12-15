/**
 * Security Invariant #4: Strict server-side upload validation using magic bytes.
 * Only JPEG, PNG, and WebP up to 3 MB are accepted. SVG, HTML, XML, scripts,
 * and spoofed extensions/MIME types are unconditionally rejected.
 */

export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface ValidatedImageUpload {
  ok: true;
  mimeType: AllowedImageMime;
  extension: "jpg" | "png" | "webp";
  size: number;
  buffer: Buffer;
}

export interface InvalidImageUpload {
  ok: false;
  error: string;
}

export type ImageValidationResult = ValidatedImageUpload | InvalidImageUpload;

function detectImageTypeFromMagicBytes(
  buf: Buffer
): { mimeType: AllowedImageMime; extension: "jpg" | "png" | "webp" } | null {
  if (buf.length < 12) {
    return null;
  }

  // Reject any leading text/XML/SVG/HTML signatures explicitly
  const headText = buf
    .subarray(0, Math.min(buf.length, 256))
    .toString("utf8")
    .trimStart()
    .toLowerCase();
  if (
    headText.startsWith("<svg") ||
    headText.startsWith("<?xml") ||
    headText.startsWith("<!doctype") ||
    headText.startsWith("<html") ||
    headText.startsWith("<script")
  ) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: "image/png", extension: "png" };
  }

  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }

  return null;
}

export function validateImageBuffer(buffer: Buffer): ImageValidationResult {
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "File gambar kosong." };
  }

  if (buffer.length > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: "Ukuran file melebihi batas maksimal 3 MB.",
    };
  }

  const detected = detectImageTypeFromMagicBytes(buffer);
  if (!detected) {
    return {
      ok: false,
      error:
        "Format file tidak didukung. Hanya gambar JPG, PNG, atau WebP asli yang diperbolehkan.",
    };
  }

  return {
    ok: true,
    mimeType: detected.mimeType,
    extension: detected.extension,
    size: buffer.length,
    buffer,
  };
}

export async function validateUploadedImageFile(
  file: File
): Promise<ImageValidationResult> {
  if (!file || typeof file.arrayBuffer !== "function") {
    return { ok: false, error: "File gambar wajib diunggah." };
  }

  if (file.size === 0) {
    return { ok: false, error: "File gambar kosong." };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: "Ukuran file melebihi batas maksimal 3 MB.",
    };
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return validateImageBuffer(buffer);
}
