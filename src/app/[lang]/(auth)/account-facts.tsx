import { getI18n } from "@/lib/i18n/server";
import styles from "./auth.module.css";

/** What the server gets to see of an account, and what happens without the password. */
export async function AccountFacts() {
  const words = (await getI18n()).t.auth;
  return (
    <aside className={styles.facts}>
      <section aria-labelledby="server">
        <h2 id="server">{words.serverTitle}</h2>
        <dl className={styles.kept}>
          {Object.values(words.server).map(({ name, what }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd className="soft">{what}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="forgot">
        <h2 id="forgot">{words.forgotTitle}</h2>
        <p>{words.forgot}</p>
      </section>
    </aside>
  );
}
