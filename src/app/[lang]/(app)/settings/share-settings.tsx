"use client";

import Link from "next/link";
import { useState } from "react";
import { Confirm, Question } from "@/components/confirm";
import { notify } from "@/components/notices";
import { PasswordForm } from "@/components/password-form";
import { ReachChoice } from "@/components/reach-choice";
import { Unfold } from "@/components/unfold";
import { useAction } from "@/components/use-action";
import { countGoals, type DeviceState, type Share } from "@/lib/device/state";
import { useI18n } from "@/lib/i18n/client";
import { openFresh } from "@/lib/paths";
import { deleteAccount, logOut, logOutAndErase, setAllShared, setSharesNew } from "@/lib/share/account";
import { type SyncStatus, useSyncStatus } from "@/lib/share/sync";
import styles from "./settings.module.css";

type Props = Pick<DeviceState, "goals" | "share">;

export function ShareSettings({ goals, share }: Props) {
  const { t } = useI18n();
  const words = t.settings;
  return (
    <section aria-labelledby="sharing">
      <div className="section-head">
        <h2 id="sharing">{words.sharing}</h2>
      </div>
      {share ? (
        <Linked goals={goals} share={share} />
      ) : (
        <>
          <p>{words.sharingOff}</p>
          <div className={styles.buttons}>
            <Link href="/signup" className="button primary">
              {words.sharingOn}
            </Link>
            <Link href="/login" className="button">
              {t.auth.login}
            </Link>
          </div>
        </>
      )}
    </section>
  );
}

const stateOf = (status: SyncStatus) =>
  status === "done" || status === "offline" || status === "unreadable" ? status : "failed";

function Linked({ goals, share }: { goals: Props["goals"]; share: Share }) {
  const { t } = useI18n();
  const words = t.settings;
  const status = useSyncStatus();
  const { run } = useAction();
  // Shows the pick at once, while it is being saved.
  const [picked, setPicked] = useState<boolean | null>(null);
  const { shared, here, undecided } = countGoals(goals);
  const unshared = here + undecided;

  const pick = (value: boolean) => {
    setPicked(value);
    run(async () => {
      await setSharesNew(value);
      setPicked(null);
    });
  };
  return (
    <>
      <div>
        <p>
          <strong>{words.account(share.email)}</strong>
        </p>
        <p className="soft">{words.state[share.needsLogin ? "paused" : stateOf(status)]}</p>
      </div>
      {share.needsLogin && (
        <Link href="/login" className="button primary">
          {t.notes.logInAgain}
        </Link>
      )}

      <ReachChoice legend={words.sharesNew} isShared={picked ?? share.sharesNew.value} onSelect={pick} />

      <div className={styles.group}>
        <p>{words.counts(shared, unshared)}</p>
        <div className={styles.buttons}>
          {unshared > 0 && (
            <Confirm
              label={words.shareAll}
              question={words.shareAllAsk(unshared)}
              answers={[{ label: words.shareAll, action: () => setAllShared(true) }]}
            />
          )}
          {(shared > 0 || share.others.length > 0) && (
            <Confirm
              label={words.keepAll}
              question={words.keepAllAsk}
              answers={[{ label: words.keepAll, action: () => setAllShared(false) }]}
            />
          )}
        </div>
      </div>

      <div className={styles.buttons}>
        <Unfold label={words.logout}>
          {({ cancel }) => <Leaving email={share.email} unshared={unshared} onCancel={cancel} />}
        </Unfold>
        {!share.needsLogin && (
          <Confirm
            label={words.remove}
            question={words.removeAsk}
            answers={[
              {
                label: words.remove,
                action: async () => {
                  await deleteAccount();
                  notify(words.removed);
                },
                isDanger: true,
              },
            ]}
          />
        )}
      </div>
    </>
  );
}

/** Asks what to do with the plans on this device, and before erasing them, for the password that brings them back. */
function Leaving({ email, unshared, onCancel }: { email: string; unshared: number; onCancel: () => void }) {
  const words = useI18n().t.settings;
  const [isErasing, setIsErasing] = useState(false);
  const leave = async (goodbye: Promise<unknown>) => {
    await goodbye;
    openFresh("/settings");
  };
  const loses = unshared > 0 && words.logoutLoses(unshared);

  if (isErasing) {
    return (
      <PasswordForm
        email={email}
        submitLabel={words.logoutErase}
        isDanger
        onSubmit={(password) => leave(logOutAndErase(password))}
        onCancel={onCancel}
      >
        <p>
          {words.logoutCheck} {loses}
        </p>
      </PasswordForm>
    );
  }
  return (
    <Question
      label={words.logout}
      question={
        <>
          {words.logoutAsk} {loses}
        </>
      }
      answers={[
        { label: words.logoutKeep, action: () => leave(logOut()) },
        { label: words.logoutErase, action: async () => setIsErasing(true), isDanger: true },
      ]}
      onCancel={onCancel}
    />
  );
}
