import Link from "next/link";
import styles from "./brand.module.css";

export function Brand({ name, href }: { name: string; href: string }) {
  return (
    <Link href={href} className={styles.brand}>
      <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
        <rect width="28" height="28" rx="6" fill="var(--brand-tile, var(--tape))" />
        <path d="M6 0v8M10 0v5M14 0v8M22 0v8" stroke="var(--ink)" strokeWidth="2" />
        <path d="M18 0v28" stroke="var(--mark)" strokeWidth="2.5" />
        <path d="M0 21h18" stroke="var(--ink)" strokeWidth="4" />
      </svg>
      {name}
    </Link>
  );
}
