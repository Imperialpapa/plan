"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { getSafari } from "@/lib/device/safari";
import { countGoals } from "@/lib/device/state";
import { useDevice } from "@/lib/device/use-device";
import { useI18n } from "@/lib/i18n/client";
import { decideOnRest, deleteOldAccount } from "@/lib/share/account";
import { reasonOf } from "@/lib/share/api";
import { deleteLocked, openWithEarlierPassword } from "@/lib/share/unlock";
import { ActionButton } from "./action-button";
import { Confirm } from "./confirm";
import styles from "./notes.module.css";
import { notify } from "./notices";
import { PasswordForm } from "./password-form";
import { Unfold } from "./unfold";

/** What the person has to know or decide about where their plans are kept. Usually nothing. */
export function Notes() {
  const { t } = useI18n();
  const router = useRouter();
  const { goals, share, oldCopy } = useDevice();
  const { undecided } = countGoals(goals);
  const words = t.notes;

  async function removeOldAccount() {
    try {
      await deleteOldAccount();
      notify(t.oldAccount.removed);
    } catch (error) {
      if (reasonOf(error) !== "login") throw error;
      // It takes the old login to delete it.
      router.push("/move");
    }
  }

  return (
    <>
      {share?.needsLogin && (
        <Note
          text={words.paused}
          actions={
            <Link href="/login" className="button compact primary">
              {words.logInAgain}
            </Link>
          }
        />
      )}
      {share && !share.needsLogin && undecided > 0 && (
        <Note
          title={words.undecidedTitle(undecided)}
          text={words.undecided}
          actions={
            <>
              <ActionButton action={() => decideOnRest(true)} className="button compact primary">
                {words.shareThem}
              </ActionButton>
              <ActionButton action={() => decideOnRest(false)}>{words.keepThem}</ActionButton>
            </>
          }
        />
      )}
      {share && !share.needsLogin && share.locked > 0 && (
        <Note
          title={t.locked.title}
          text={t.locked.text}
          actions={
            <>
              <Unfold label={t.locked.open} className="button compact primary">
                {({ cancel }) => (
                  <PasswordForm
                    email={share.email}
                    label={t.locked.password}
                    submitLabel={t.locked.submit}
                    onSubmit={async (password) => {
                      notify(t.locked.opened(await openWithEarlierPassword(password)));
                      cancel();
                    }}
                    onCancel={cancel}
                  />
                )}
              </Unfold>
              <Confirm
                label={t.locked.remove}
                question={t.locked.removeAsk}
                answers={[
                  {
                    label: t.locked.remove,
                    action: async () => {
                      await deleteLocked();
                      notify(t.locked.removed);
                    },
                    isDanger: true,
                  },
                ]}
              />
            </>
          }
        />
      )}
      {oldCopy && (
        <Note
          title={t.oldAccount.leftTitle}
          text={t.oldAccount.left(oldCopy.count)}
          actions={<ActionButton action={removeOldAccount}>{t.oldAccount.remove}</ActionButton>}
        />
      )}
    </>
  );
}

function Note({ title, text, actions }: { title?: string; text: string; actions: ReactNode }) {
  return (
    <section className={styles.note}>
      {title && <h2>{title}</h2>}
      <p>{text}</p>
      <div className={styles.actions}>{actions}</div>
    </section>
  );
}

/** Tells people whose browser may clear the plans how to keep them. */
export function SafariHint() {
  const { t } = useI18n();
  const { share } = useDevice();
  const safari = getSafari();
  if (!safari || share) return null;
  return <p className={styles.hint}>{safari === "phone" ? t.notes.safariPhone : t.notes.safariComputer}</p>;
}
