"use client";

import Link from "next/link";
import { useState } from "react";
import { Confirm } from "@/components/confirm";
import { notify } from "@/components/notices";
import { ReachChoice } from "@/components/reach-choice";
import { useAction } from "@/components/use-action";
import { countGoals, type DeviceState, type Share } from "@/lib/device/state";
import { useI18n } from "@/lib/i18n/client";
import { openFresh } from "@/lib/paths";
import { deleteAccount, logOut, setAllShared, setSharesNew } from "@/lib/share/account";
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
  const leave = (erases: boolean) => async () => {
    await logOut({ erases });
    openFresh("/settings");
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
        <Confirm
          label={words.logout}
          question={`${words.logoutAsk}${unshared ? ` ${words.logoutLoses(unshared)}` : ""}`}
          answers={[
            { label: words.logoutKeep, action: leave(false) },
            { label: words.logoutErase, action: leave(true), isDanger: true },
          ]}
        />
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
