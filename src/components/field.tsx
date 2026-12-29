import { type ComponentProps, type ReactNode, useId } from "react";
import styles from "./field.module.css";

type FieldProps = ComponentProps<"input"> & {
  label: string;
  hint?: string;
  /** What is wrong with it. Takes the place of the hint. */
  problem?: string;
  /** A button next to the label. */
  action?: ReactNode;
};

export function Field({ label, hint, problem, action, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <div className={styles.head}>
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <input
        id={id}
        className="input"
        aria-required="true"
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem || hint ? `${id}-note` : undefined}
        {...input}
      />
      {problem ? (
        <p id={`${id}-note`} className="error" role="alert">
          {problem}
        </p>
      ) : (
        hint && (
          <p id={`${id}-note`} className="soft small">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** The name an account goes by. */
export const EmailField = (props: FieldProps) => (
  <Field name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} {...props} />
);

export const isEmail = (text: string) => /^\S+@\S+\.\S+$/.test(text);
