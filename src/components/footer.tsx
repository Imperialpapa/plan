import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";
import styles from "./footer.module.css";

export async function Footer() {
  const { t } = await getI18n();
  return (
    <footer className={`wrap ${styles.footer}`}>
      <Link href="/privacy">{t.common.privacy}</Link>
    </footer>
  );
}
