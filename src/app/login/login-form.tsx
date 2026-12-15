"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";

export function LoginForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };

      if (!res.ok) {
        setError(data.error || "Gagal masuk. Periksa kredensial Anda.");
        setSubmitting(false);
        return;
      }

      const safeTarget =
        nextPath.startsWith("/admin") && !nextPath.startsWith("//")
          ? nextPath
          : "/admin";

      router.replace(safeTarget);
      router.refresh();
    } catch {
      setError("Koneksi terputus. Silakan coba lagi.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="stack-md">
      {error && (
        <div className="callout callout--error" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="field">
        <label htmlFor="login-username" className="field-label">
          Username Admin
        </label>
        <input
          id="login-username"
          type="text"
          className="input"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          disabled={submitting}
        />
      </div>

      <div className="field">
        <label htmlFor="login-password" className="field-label">
          Password
        </label>
        <input
          id="login-password"
          type="password"
          className="input"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Masukkan password admin"
          required
          disabled={submitting}
        />
      </div>

      <button
        type="submit"
        className="btn btn-primary btn-lg btn-full"
        disabled={submitting}
      >
        <Lock size={15} strokeWidth={2} />
        <span>{submitting ? "Memverifikasi..." : "Masuk ke Admin"}</span>
      </button>
    </form>
  );
}
