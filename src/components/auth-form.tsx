"use client";

import Link from "next/link";
import { type FormEvent, useId, useState } from "react";
import { authClient, openFresh } from "@/lib/auth-client";
import { readCookie, writeLocaleCookie } from "@/lib/cookies";
import { isLocale, LOCALE_COOKIE } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/client";
import { PASSWORD_MIN } from "@/lib/limits";
import styles from "./auth-form.module.css";

type Failure = { field: "name" | "email" | "password" | null; message: string };

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const { t } = useI18n();
  const words = t.auth;
  const isSignup = mode === "signup";
  const id = useId();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [isPending, setIsPending] = useState(false);

  const explain = (error: { code?: string; status: number }): Failure => {
    if (error.status === 429) return { field: null, message: words.errors.tooMany };
    switch (error.code) {
      case "INVALID_EMAIL_OR_PASSWORD":
        return { field: null, message: words.errors.credentials };
      case "USER_ALREADY_EXISTS":
      case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
        return { field: "email", message: words.errors.emailTaken };
      case "INVALID_EMAIL":
        return { field: "email", message: words.errors.email };
      case "PASSWORD_TOO_SHORT":
        return { field: "password", message: words.errors.password(PASSWORD_MIN) };
      default:
        return { field: null, message: words.errors.failed };
    }
  };

  const check = (name: string, email: string, password: string): Failure | null => {
    if (isSignup && !name) return { field: "name", message: words.errors.name };
    if (!/^\S+@\S+\.\S+$/.test(email)) return { field: "email", message: words.errors.email };
    if (isSignup && password.length < PASSWORD_MIN) {
      return { field: "password", message: words.errors.password(PASSWORD_MIN) };
    }
    return null;
  };

  const fail = (form: HTMLFormElement, next: Failure) => {
    setFailure(next);
    setIsPending(false);
    if (next.field) (form.elements.namedItem(next.field) as HTMLInputElement | null)?.focus();
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));

    const problem = check(name, email, password);
    if (problem) return fail(form, problem);

    setFailure(null);
    setIsPending(true);
    try {
      const { data: result, error } = isSignup
        ? await authClient.signUp.email({ name, email, password, locale: readCookie(LOCALE_COOKIE) })
        : await authClient.signIn.email({ email, password });
      if (error) return fail(form, explain(error));

      // On a new device, start in the language saved on the account.
      const saved = (result.user as { locale?: string | null }).locale;
      if (isLocale(saved) && !readCookie(LOCALE_COOKIE)) writeLocaleCookie(saved);
      openFresh("/");
    } catch {
      fail(form, { field: null, message: words.errors.failed });
    }
  }

  const field = (name: "name" | "email" | "password", props: React.ComponentProps<"input">, hint?: string) => {
    const isWrong = failure?.field === name;
    return (
      <div className="field">
        <label htmlFor={`${id}-${name}`}>{words[name]}</label>
        <input
          id={`${id}-${name}`}
          name={name}
          className="input"
          aria-required="true"
          aria-invalid={isWrong || undefined}
          aria-describedby={isWrong || hint ? `${id}-${name}-hint` : undefined}
          {...props}
        />
        {isWrong ? (
          <p id={`${id}-${name}-hint`} className="error" role="alert">
            {failure.message}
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
        <h2>{isSignup ? words.signupTitle : words.loginTitle}</h2>
        {isSignup && field("name", { autoComplete: "name", maxLength: 50 })}
        {field("email", { type: "email", autoComplete: "email", autoCapitalize: "none", spellCheck: false })}
        {field(
          "password",
          { type: "password", autoComplete: isSignup ? "new-password" : "current-password", maxLength: 128 },
          isSignup ? words.passwordHint(PASSWORD_MIN) : undefined,
        )}
        {failure && !failure.field && (
          <p className="error" role="alert">
            {failure.message}
          </p>
        )}
        <button type="submit" className="button primary" disabled={isPending}>
          {isSignup ? words.signup : words.login}
        </button>
      </form>
      <p className={styles.other}>
        {isSignup ? words.haveAccount : words.newHere}{" "}
        <Link href={isSignup ? "/login" : "/signup"}>{isSignup ? words.loginTitle : words.signupTitle}</Link>
      </p>
    </section>
  );
}
