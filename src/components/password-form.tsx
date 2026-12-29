"use client";

import { type FormEvent, type ReactNode, useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import { type Reason, reasonOf } from "@/lib/share/api";
import { checkNewPassword, focusOn, PasswordFields, type PasswordProblem } from "./password-fields";
import styles from "./password-form.module.css";

type PasswordFormProps = {
  /** The account the password belongs to. */
  email: string;
  isNew?: boolean;
  label?: string;
  submitLabel: string;
  isDanger?: boolean;
  /** Once this is done, the form has to make way for something else. If it fails, the form says why. */
  onSubmit: (password: string) => Promise<unknown>;
  /** For a form that opened in place of a button. */
  onCancel?: () => void;
  /** What to know before typing. */
  children?: ReactNode;
};

/** Asks for the password of a known account, or for a new one. */
export function PasswordForm({
  email,
  isNew = false,
  label,
  submitLabel,
  isDanger = false,
  onSubmit,
  onCancel,
  children,
}: PasswordFormProps) {
  const { t } = useI18n();
  const [problem, setProblem] = useState<PasswordProblem | null>(null);
  const [reason, setReason] = useState<Reason | null>(null);
  const [isPending, setIsPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const found = isNew ? checkNewPassword(data, t) : null;
    setProblem(found);
    setReason(null);
    if (found) return focusOn(form, found.field);

    setIsPending(true);
    try {
      await onSubmit(String(data.get("password")));
    } catch (error) {
      setReason(reasonOf(error));
      setIsPending(false);
      focusOn(form, "password");
    }
  }

  return (
    <form onSubmit={submit} noValidate className={`${styles.form} ${onCancel ? styles.unfolded : ""}`}>
      {children}
      {/* Tells password managers which account it is for. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <PasswordFields
        isNew={isNew}
        label={label ?? (isNew ? t.password.fresh : t.auth.password)}
        labelAgain={t.password.freshAgain}
        problem={problem}
        autoFocus={onCancel !== undefined}
      />
      {reason && (
        <p className="error" role="alert">
          {t.problem[reason]}
        </p>
      )}
      <div className={styles.buttons}>
        <button type="submit" className={`button ${isDanger ? "danger" : "primary"}`} disabled={isPending}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="button" disabled={isPending} onClick={onCancel}>
            {t.common.cancel}
          </button>
        )}
      </div>
    </form>
  );
}
