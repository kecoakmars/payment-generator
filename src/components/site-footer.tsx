import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function SiteFooter({
  storeName,
  variant = "checkout",
}: {
  storeName: string;
  variant?: "checkout" | "admin";
}) {
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div
        className={
          variant === "checkout"
            ? "site-footer-inner site-footer-inner--checkout"
            : "site-footer-inner"
        }
      >
        <div className="site-footer-left">
          <span>
            &copy; {year} {storeName}.
          </span>
          <span className="trust-badge">
            <ShieldCheck size={13} strokeWidth={2.1} />
            <span>Berstandar Hukum &bull; 100% Terpercaya</span>
          </span>
        </div>

        <nav className="footer-links" aria-label="Legal">
          <Link href="/legal/license">License</Link>
          <Link href="/legal/privacy">Privacy Policy</Link>
          <Link href="/legal/terms">Terms &amp; Policy</Link>
        </nav>
      </div>
    </footer>
  );
}
