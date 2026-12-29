"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { countGoals } from "@/lib/device/state";
import { useDevice } from "@/lib/device/use-device";
import { useI18n } from "@/lib/i18n/client";
import { PASSWORD_MIN } from "@/lib/limits";
import { openFresh } from "@/lib/paths";
import { createAccount, logIn, moveFromOldAccount } from "@/lib/share/account";
import { type Reason, reasonOf } from "@/lib/share/api";
import { useCanRecover } from "@/lib/share/offered";
import styles from "./auth-form.module.css";
import { EmailField, isEmail } from "./field";
import { checkNewPassword, focusOn, PasswordFields, type PasswordProblem } from "./password-fields";
import { ReachChoice } from "./reach-choice";
import { RecoveryStep } from "./recovery-link";

/** "old" is for accounts from when the plans were kept on the server. */
type Mode = "signup" | "login" | "old";
type Failure = PasswordProblem | { field: "email"; message: string } | { field: null; reason: Reason };

export function AuthForm({ mode }: { mode: Mode }) {
  const { t } = useI18n();
  const words = t.auth;
  const router = useRouter();
  const { goals, share, oldCopy } = useDevice();
  const canRecover = useCanRecover();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [sharesNew, setSharesNew] = useState(true);
  const [sharesExisting, setSharesExisting] = useState(true);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  const isSignup = mode === "signup";
  const { shared, undecided } = countGoals(goals);
  const isSharing = share !== null && !share.needsLogin;

  // There is nothing to do here on a device that already shares.
  useEffect(() => {
    if (isSharing && !isPending) router.replace("/settings");
  }, [isSharing, isPending, router]);

  function fail(form: HTMLFormElement, next: Failure) {
    setFailure(next);
    setIsPending(false);
    if (next.field) focusOn(form, next.field);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    if (!isEmail(email)) return fail(form, { field: "email", message: words.checkEmail });
    const problem = isSignup ? checkNewPassword(data, t) : null;
    if (problem) return fail(form, problem);

    setFailure(null);
    setIsPending(true);
    try {
      if (isSignup) await createAccount(email, password, { sharesNew, sharesExisting });
      else await (mode === "login" ? logIn : moveFromOldAccount)(email, password);
      if (isSignup && canRecover) setCreated({ email, password });
      else openFresh("/");
    } catch (error) {
      const reason = reasonOf(error);
      fail(form, reason === "emailTaken" ? { field: "email", message: t.problem[reason] } : { field: null, reason });
    }
  }

  if (created) return <RecoveryStep {...created} />;
  return (
    <section>
      <form onSubmit={submit} noValidate className={styles.form}>
        <h2>{{ signup: words.signupTitle, login: words.loginTitle, old: t.oldAccount.title }[mode]}</h2>
        {mode === "old" && (
          <p>
            {t.oldAccount.intro} {t.oldAccount.password}
          </p>
        )}
        <EmailField
          label={words.email}
          defaultValue={share?.email ?? oldCopy?.email}
          problem={failure?.field === "email" ? failure.message : undefined}
        />
        <PasswordFields
          isNew={isSignup}
          label={words.password}
          hint={isSignup ? words.passwordHint(PASSWORD_MIN) : undefined}
          problem={failure?.field === "password" || failure?.field === "again" ? failure : null}
        />
        {isSignup && (
          <>
            <ReachChoice legend={words.sharesNew} isShared={sharesNew} onSelect={setSharesNew} />
            {shared + undecided > 0 && (
              <ReachChoice
                legend={words.sharesExisting(shared + undecided)}
                isShared={sharesExisting}
                onSelect={setSharesExisting}
              />
            )}
            <p className="soft small">
              {words.changeLater} {words.age}
            </p>
          </>
        )}
        {oldCopy && mode !== "old" && <p className="soft small">{t.oldAccount.replaced}</p>}
        {failure && !failure.field && (
          <p className="error" role="alert">
            {t.problem[failure.reason]}
          </p>
        )}
        <button type="submit" className="button primary" disabled={isPending}>
          {{ signup: words.signup, login: words.login, old: t.oldAccount.submit }[mode]}
        </button>
      </form>
      {mode === "login" && (
        <p className={styles.other}>
          <Link href="/reset">{t.reset.link}</Link>
        </p>
      )}
      {mode !== "old" && (
        <p className={styles.other}>
          {isSignup ? words.haveAccount : words.newHere}{" "}
          <Link href={isSignup ? "/login" : "/signup"}>{isSignup ? words.loginTitle : words.signupTitle}</Link>
        </p>
      )}
      {mode === "login" && failure && !failure.field && failure.reason === "credentials" && (
        <p className={styles.other}>
          <Link href="/move">{t.oldAccount.link}</Link>
        </p>
      )}
    </section>
  );
}
