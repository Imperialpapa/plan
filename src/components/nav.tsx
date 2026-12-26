"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useI18n } from "@/lib/i18n/client";
import { Icon } from "./icon";
import styles from "./nav.module.css";

const ITEMS = [
  { key: "today", href: "/", segment: null, icon: "today" },
  { key: "plans", href: "/plans", segment: "plans", icon: "plans" },
  { key: "add", href: "/plans/new", segment: undefined, icon: "plus" },
  { key: "review", href: "/review", segment: "review", icon: "review" },
  { key: "settings", href: "/settings", segment: "settings", icon: "settings" },
] as const;

/** Which item is lit depends on the address, which is unknown while the frame is prepared. */
export function Nav() {
  return <NavList current={useSelectedLayoutSegment()} />;
}

/** One menu: a bar under the thumb on phones, part of the header on wide screens. */
export function NavList({ current }: { current?: string | null }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t.nav.label} className={styles.nav}>
      {ITEMS.map(({ key, href, segment, icon }) => (
        <Link
          key={key}
          href={href}
          className={key === "add" ? styles.add : styles.item}
          aria-current={current !== undefined && segment === current ? "page" : undefined}
        >
          <Icon name={icon} weight={2} />
          <span>{t.nav[key]}</span>
        </Link>
      ))}
    </nav>
  );
}
