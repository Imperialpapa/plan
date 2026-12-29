"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Dictionary } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { PASSWORD_MIN } from "@/lib/limits";
import { Field } from "./field";

export type PasswordProblem = { field: "password" | "again"; message: string };

type PasswordFieldsProps = {
  /** Asks for it twice. A slip in a new password would lock the person out. */
  isNew?: boolean;
  label: string;
  labelAgain?: string;
  hint?: string;
  problem?: PasswordProblem | null;
  autoFocus?: boolean;
};

/** One password or a new one, named "password" and "again" in the form around it. */
export function PasswordFields({ isNew = false, label, labelAgain, hint, problem, autoFocus }: PasswordFieldsProps) {
  const { t } = useI18n();
  const words = t.password;
  const first = useRef<HTMLInputElement>(null);
  const [isShown, setIsShown] = useState(false);

  // Browsers remember what was typed in ordinary fields, so these turn back into passwords before the form is sent.
  // Also when the page is left, because it may be kept in memory.
  useLayoutEffect(() => {
    const form = first.current?.form;
    const hide = () => setIsShown(false);
    form?.addEventListener("submit", hide);
    return () => {
      form?.removeEventListener("submit", hide);
      hide();
    };
  }, []);

  const field = {
    type: isShown ? "text" : "password",
    autoComplete: isNew ? "new-password" : "current-password",
    autoCapitalize: "none",
    autoCorrect: "off",
    spellCheck: false,
    maxLength: 128,
  };
  const problemWith = (name: PasswordProblem["field"]) => (problem?.field === name ? problem.message : undefined);
  return (
    <>
      <Field
        {...field}
        ref={first}
        name="password"
        label={label}
        hint={hint}
        problem={problemWith("password")}
        autoFocus={autoFocus}
        action={
          <button
            type="button"
            aria-label={isShown ? words.hideLong : words.showLong}
            onClick={() => setIsShown((before) => !before)}
          >
            {isShown ? words.hide : words.show}
          </button>
        }
      />
      {isNew && <Field {...field} name="again" label={labelAgain ?? words.again} problem={problemWith("again")} />}
    </>
  );
}

/** What is wrong with a new password, if anything. */
export function checkNewPassword(data: FormData, t: Dictionary): PasswordProblem | null {
  const password = String(data.get("password"));
  if (password.length < PASSWORD_MIN) return { field: "password", message: t.auth.checkPassword(PASSWORD_MIN) };
  return password === data.get("again") ? null : { field: "again", message: t.password.differs };
}

export const focusOn = (form: HTMLFormElement, name: string) =>
  (form.elements.namedItem(name) as HTMLInputElement | null)?.focus();
