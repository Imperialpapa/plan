"use client";

import { type FormEvent, useId, useLayoutEffect, useState } from "react";
import { authClient, openFresh } from "@/lib/auth-client";
import { useI18n } from "@/lib/i18n/client";
import styles from "./delete-account.module.css";
import { useAction } from "./use-action";

/** Asks for the password before deleting everything. */
export function DeleteAccount() {
  const { t } = useI18n();
  const id = useId();
  const [isAsking, setIsAsking] = useState(false);
  const [isWrong, setIsWrong] = useState(false);
  const { isPending, run } = useAction();

  const close = () => {
    setIsAsking(false);
    setIsWrong(false);
  };
  // The page may be kept in memory after leaving; don't come back to an open question.
  useLayoutEffect(() => close, []);

  if (!isAsking) {
    return (
      <button type="button" className="button" onClick={() => setIsAsking(true)}>
        {t.settings.removeStart}
      </button>
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    if (!password) return setIsWrong(true);
    run(async () => {
      const { error } = await authClient.deleteUser({ password });
      if (error?.code === "INVALID_PASSWORD") return setIsWrong(true);
      if (error) throw new Error(error.message);
      openFresh("/signup");
    });
  }

  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      <div className="field">
        <label htmlFor={id}>{t.settings.removePassword}</label>
        <input
          id={id}
          name="password"
          type="password"
          className="input"
          autoComplete="current-password"
          autoFocus
          aria-invalid={isWrong || undefined}
          aria-describedby={isWrong ? `${id}-error` : undefined}
          onChange={() => setIsWrong(false)}
        />
        {isWrong && (
          <p id={`${id}-error`} className="error" role="alert">
            {t.settings.wrongPassword}
          </p>
        )}
      </div>
      <div className={styles.buttons}>
        <button type="submit" className="button danger" disabled={isPending}>
          {t.settings.removeYes}
        </button>
        <button type="button" className="button" onClick={close}>
          {t.common.cancel}
        </button>
      </div>
    </form>
  );
}
