"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({
  value,
  label = "Salin",
  copiedLabel = "Tersalin",
  variant = "secondary",
  size = "sm",
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  const sizeClass = size === "sm" ? "btn-sm" : "";

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`btn btn-${variant} ${sizeClass}`.trim()}
    >
      {copied ? (
        <>
          <Check size={14} strokeWidth={2.2} />
          <span>{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy size={14} strokeWidth={1.9} />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
