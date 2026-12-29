"use client";

import { useRef, useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import { openFresh } from "@/lib/paths";
import { makeRecoveryLink } from "@/lib/share/recovery";
import { ActionButton } from "./action-button";
import { notify } from "./notices";
import styles from "./recovery-link.module.css";

type MadeLinkProps = { link: string; email: string; closeLabel: string; onClose: () => void };

/** The link right after it was made. Neither the app nor the server can show it again. */
export function MadeLink({ link, email, closeLabel, onClose }: MadeLinkProps) {
  const words = useI18n().t.recovery;
  const field = useRef<HTMLInputElement>(null);

  // Written by the person's own mail app, so that the link doesn't pass through the server.
  const text = encodeURIComponent(words.letter(link).replaceAll("\n", "\r\n"));
  const mail = `mailto:${encodeURIComponent(email).replace("%40", "@")}?subject=${encodeURIComponent(words.subject)}&body=${text}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      notify(words.copied);
    } catch {
      field.current?.select();
      notify(words.notCopied);
    }
  }

  return (
    <div className={styles.made}>
      <p role="status">{words.made}</p>
      <input
        ref={field}
        className="input"
        aria-label={words.title}
        value={link}
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <p className="soft small">{words.warning}</p>
      <div className={styles.buttons}>
        <a href={mail} className="button primary">
          {words.mail}
        </a>
        <button type="button" className="button" onClick={copy}>
          {words.copy}
        </button>
        <button type="button" className="button" onClick={onClose}>
          {closeLabel}
        </button>
      </div>
    </div>
  );
}

/** Offers a link to someone who just chose a password, as long as the app still has it in memory. */
export function RecoveryStep({ email, password }: { email: string; password: string }) {
  const words = useI18n().t.recovery;
  const [link, setLink] = useState<string | null>(null);
  const goOn = () => openFresh("/");
  return (
    <section className={styles.step}>
      <h2>{words.stepTitle}</h2>
      {link ? (
        <MadeLink link={link} email={email} closeLabel={words.toPlans} onClose={goOn} />
      ) : (
        <>
          <p>{words.about}</p>
          <div className={styles.buttons}>
            <ActionButton className="button primary" action={async () => setLink(await makeRecoveryLink(password))}>
              {words.make}
            </ActionButton>
            <button type="button" className="button" onClick={goOn}>
              {words.later}
            </button>
          </div>
          <p className="soft small">{words.laterHint}</p>
        </>
      )}
    </section>
  );
}
