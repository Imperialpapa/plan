"use client";

import { type FormEvent, useState } from "react";
import { getState } from "@/lib/device/store";
import { useDevice } from "@/lib/device/use-device";
import { useHash } from "@/lib/hash";
import { useI18n } from "@/lib/i18n/client";
import { openFresh } from "@/lib/paths";
import { resetPassword } from "@/lib/share/account";
import { askForMail, type Reason, reasonOf } from "@/lib/share/api";
import { fromBase64 } from "@/lib/share/crypto";
import { useCanRecover } from "@/lib/share/offered";
import styles from "./auth-form.module.css";
import { EmailField, isEmail } from "./field";
import { PasswordForm } from "./password-form";
import { RecoveryStep } from "./recovery-link";

/** Takes the link from the mail apart. Null when there is none, or not all of it. */
function readLink(hash: string) {
  const [token = "", address = ""] = hash.split(".");
  try {
    const email = new TextDecoder().decode(fromBase64(address.replaceAll("-", "+").replaceAll("_", "/")));
    return token && isEmail(email) ? { token, email } : null;
  } catch {
    return null;
  }
}

/** Asks where to send the link, and once it is opened, for the new password. */
export function ResetForm({ canMail }: { canMail: boolean }) {
  const { t } = useI18n();
  const words = t.reset;
  const { share } = useDevice();
  const canRecover = useCanRecover();
  const hash = useHash();
  const link = readLink(hash);
  const [usedUp, setUsedUp] = useState("");
  const [chosen, setChosen] = useState<{ email: string; password: string } | null>(null);

  if (chosen) return <RecoveryStep {...chosen} />;
  if (!canMail || !canRecover) {
    return (
      <section className={styles.form}>
        <h2>{words.title}</h2>
        <p>{words.unavailable}</p>
      </section>
    );
  }
  if (!link || usedUp === hash) {
    return <AskForLink email={link?.email ?? share?.email} reason={hash ? "link" : null} />;
  }

  const { token, email } = link;
  async function choose(password: string) {
    try {
      await resetPassword(token, email, password);
    } catch (error) {
      if (reasonOf(error) !== "link") throw error;
      return setUsedUp(hash);
    }
    // Accounts from when the plans were kept on the server can't share, so there is nothing a link could open.
    if (getState()?.share) setChosen({ email, password });
    else openFresh("/");
  }
  return (
    <section className={styles.form}>
      <h2>{words.newTitle}</h2>
      <p>{words.newIntro(email)}</p>
      <PasswordForm key={hash} email={email} isNew submitLabel={words.submit} onSubmit={choose}>
        <p className="soft small">{words.effect}</p>
      </PasswordForm>
    </section>
  );
}

function AskForLink({ email: known, reason }: { email?: string; reason: Reason | null }) {
  const { t, locale } = useI18n();
  const words = t.reset;
  const [email, setEmail] = useState(known ?? "");
  const [problem, setProblem] = useState<string | null>(reason && t.problem[reason]);
  const [isWrong, setIsWrong] = useState(false);
  const [stage, setStage] = useState<"start" | "sending" | "sent">("start");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const isRight = isEmail(email.trim());
    setIsWrong(!isRight);
    setProblem(null);
    if (!isRight) return;
    setStage("sending");
    try {
      await askForMail(email.trim(), locale);
      setStage("sent");
    } catch (error) {
      setProblem(t.problem[reasonOf(error)]);
      setStage("start");
    }
  }

  if (stage === "sent") {
    return (
      <section className={styles.form}>
        <h2>{words.title}</h2>
        <p role="status">{words.sent(email.trim())}</p>
        <p className="soft small">{words.notThere}</p>
        <button type="button" className="button" onClick={() => setStage("start")}>
          {words.otherEmail}
        </button>
      </section>
    );
  }
  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      <h2>{words.title}</h2>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <p>{words.intro}</p>
      <EmailField
        label={t.auth.email}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        problem={isWrong ? t.auth.checkEmail : undefined}
      />
      <p className="soft small">{words.better}</p>
      <button type="submit" className="button primary" disabled={stage === "sending"}>
        {words.send}
      </button>
    </form>
  );
}
