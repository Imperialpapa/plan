"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentProps, type FormEvent, useEffect, useId, useState } from "react";
import { countGoals } from "@/lib/device/state";
import { useDevice } from "@/lib/device/use-device";
import { useI18n } from "@/lib/i18n/client";
import { PASSWORD_MIN } from "@/lib/limits";
import { openFresh } from "@/lib/paths";
import { createAccount, logIn, moveFromOldAccount } from "@/lib/share/account";
import { type Reason, reasonOf } from "@/lib/share/api";
import styles from "./auth-form.module.css";
import { ReachChoice } from "./reach-choice";

/** "old" is for accounts from when the plans were kept on the server. */
type Mode = "signup" | "login" | "old";
type Field = "email" | "password";
type Failure = { field: Field; message: string } | { field: null; reason: Reason };

export function AuthForm({ mode }: { mode: Mode }) {
  const { t } = useI18n();
  const words = t.auth;
  const router = useRouter();
  const id = useId();
  const { goals, share, oldCopy } = useDevice();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [sharesNew, setSharesNew] = useState(true);
  const [sharesExisting, setSharesExisting] = useState(true);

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
    if (next.field) (form.elements.namedItem(next.field) as HTMLInputElement | null)?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    if (!/^\S+@\S+\.\S+$/.test(email)) return fail(form, { field: "email", message: words.checkEmail });
    if (isSignup && password.length < PASSWORD_MIN) {
      return fail(form, { field: "password", message: words.checkPassword(PASSWORD_MIN) });
    }

    setFailure(null);
    setIsPending(true);
    try {
      if (isSignup) await createAccount(email, password, { sharesNew, sharesExisting });
      else await (mode === "login" ? logIn : moveFromOldAccount)(email, password);
      openFresh("/");
    } catch (error) {
      const reason = reasonOf(error);
      fail(form, reason === "emailTaken" ? { field: "email", message: t.problem[reason] } : { field: null, reason });
    }
  }

  const field = (name: Field, props: ComponentProps<"input">, hint?: string) => {
    const problem = failure?.field === name ? failure.message : undefined;
    return (
      <div className="field">
        <label htmlFor={`${id}-${name}`}>{words[name]}</label>
        <input
          id={`${id}-${name}`}
          name={name}
          className="input"
          aria-required="true"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem || hint ? `${id}-${name}-hint` : undefined}
          {...props}
        />
        {problem ? (
          <p id={`${id}-${name}-hint`} className="error" role="alert">
            {problem}
          </p>
        ) : (
          hint && (
            <p id={`${id}-${name}-hint`} className="soft small">
              {hint}
            </p>
          )
        )}
      </div>
    );
  };

  return (
    <section>
      <form onSubmit={submit} noValidate className={styles.form}>
        <h2>{{ signup: words.signupTitle, login: words.loginTitle, old: t.oldAccount.title }[mode]}</h2>
        {mode === "old" && (
          <p>
            {t.oldAccount.intro} {t.oldAccount.password}
          </p>
        )}
        {field("email", {
          type: "email",
          autoComplete: "email",
          autoCapitalize: "none",
          spellCheck: false,
          defaultValue: share?.email ?? oldCopy?.email,
        })}
        {field(
          "password",
          { type: "password", autoComplete: isSignup ? "new-password" : "current-password", maxLength: 128 },
          isSignup ? words.passwordHint(PASSWORD_MIN) : undefined,
        )}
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
