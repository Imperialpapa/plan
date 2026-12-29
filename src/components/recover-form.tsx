"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import type { Share } from "@/lib/device/state";
import { useDevice } from "@/lib/device/use-device";
import { useHash } from "@/lib/hash";
import { useI18n } from "@/lib/i18n/client";
import { type FoundByLink, type Reason, reasonOf } from "@/lib/share/api";
import { isRecoveryCode } from "@/lib/share/crypto";
import { lookUpLink, recoverWithLink } from "@/lib/share/recovery";
import { openWithLink } from "@/lib/share/unlock";
import { ActionButton } from "./action-button";
import styles from "./auth-form.module.css";
import { PasswordForm } from "./password-form";

type Answer = { code: string } & ({ found: FoundByLink | null } | { reason: Reason });

/** Where the recovery link leads. */
export function RecoverForm() {
  const { t } = useI18n();
  const words = t.recovery;
  const { share } = useDevice();
  const code = useHash();
  const [tries, setTries] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [opened, setOpened] = useState<number | null>(null);

  useEffect(() => {
    if (!isRecoveryCode(code)) return;
    let isCurrent = true;
    lookUpLink(code).then(
      (found) => isCurrent && setAnswer({ code, found }),
      (error: unknown) => isCurrent && setAnswer({ code, reason: reasonOf(error) }),
    );
    return () => {
      isCurrent = false;
    };
  }, [code, tries]);

  const goHome = () => {
    // Takes the link out of the way back as well.
    window.location.replace("/");
  };
  const frame = (content: ReactNode) => (
    <section className={styles.form}>
      <h2>{words.useTitle}</h2>
      {content}
    </section>
  );

  if (opened !== null) {
    return frame(
      <>
        <p role="status">{t.locked.opened(opened)}</p>
        <button type="button" className="button primary" onClick={goHome}>
          {words.toPlans}
        </button>
      </>,
    );
  }
  if (!isRecoveryCode(code)) return frame(<p>{words.cut}</p>);
  if (answer?.code !== code) return frame(<p role="status">{words.checking}</p>);
  if ("reason" in answer) {
    return frame(
      <>
        <p className="error" role="alert">
          {t.problem[answer.reason]}
        </p>
        <button type="button" className="button" onClick={() => setTries((before) => before + 1)}>
          {t.error.retry}
        </button>
      </>,
    );
  }
  const { found } = answer;
  if (!found) {
    return frame(
      <>
        <p>{words.gone}</p>
        <p>
          <Link href="/reset">{t.reset.link}</Link>
        </p>
      </>,
    );
  }
  if (found.isLocked) {
    return frame(
      <>
        <p>{words.before}</p>
        {isLoggedIn(share, found.userId) ? (
          <ActionButton className="button primary" action={async () => setOpened(await openWithLink(code))}>
            {words.open}
          </ActionButton>
        ) : (
          <>
            <p>{words.logInFirst(found.email)}</p>
            <Link href="/login" className="button primary">
              {t.auth.login}
            </Link>
          </>
        )}
      </>,
    );
  }
  return frame(
    <>
      <p>{words.use(found.email)}</p>
      <PasswordForm
        email={found.email}
        isNew
        submitLabel={words.submit}
        onSubmit={async (password) => {
          await recoverWithLink(code, password);
          goHome();
        }}
      >
        <p className="soft small">{t.reset.effect}</p>
      </PasswordForm>
    </>,
  );
}

const isLoggedIn = (share: Share | null, userId: string) => share?.userId === userId && !share.needsLogin;
