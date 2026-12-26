import type { I18n } from "@/lib/i18n";
import { Icon } from "./icon";
import { InPageLink } from "./in-page-link";
import styles from "./year-switch.module.css";

type YearSwitchProps = { i18n: I18n; path: string; year: number; thisYear: number };

/** Steps a page back and forth by a year. */
export function YearSwitch({ i18n: { t }, path, year, thisYear }: YearSwitchProps) {
  const step = (to: number) => (
    <InPageLink
      href={to === thisYear ? path : `${path}?year=${to}`}
      className={styles.step}
      aria-label={t.plans.showYear(to)}
    >
      <Icon name="chevron" />
    </InPageLink>
  );
  return (
    <span className={styles.switch}>
      {step(year - 1)}
      {step(year + 1)}
    </span>
  );
}
