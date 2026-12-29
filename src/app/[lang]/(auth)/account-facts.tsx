import { ForgotWays } from "@/components/forgot-ways";
import { NamedList } from "@/components/named-list";
import { getI18n } from "@/lib/i18n/server";
import { canSendMail } from "@/lib/mail";
import styles from "./auth.module.css";

/** What the server gets to see of an account, and what happens without the password. */
export async function AccountFacts() {
  const words = (await getI18n()).t.auth;
  return (
    <aside className={styles.facts}>
      <section aria-labelledby="server">
        <h2 id="server">{words.serverTitle}</h2>
        <NamedList items={Object.values(words.server)} />
      </section>
      <Forgot />
    </aside>
  );
}

export const ForgotFacts = () => (
  <aside className={styles.facts}>
    <Forgot />
  </aside>
);

async function Forgot() {
  const words = (await getI18n()).t.auth;
  return (
    <section aria-labelledby="forgot">
      <h2 id="forgot">{words.forgotTitle}</h2>
      <ForgotWays canMail={canSendMail()} />
    </section>
  );
}
