"use client";

import { type ChangeEvent, useRef } from "react";
import { Confirm } from "@/components/confirm";
import { notify } from "@/components/notices";
import { SafariHint } from "@/components/notes";
import { useAction } from "@/components/use-action";
import { bringIn, readBackup, writeBackup } from "@/lib/device/backup";
import { type DeviceState, EMPTY } from "@/lib/device/state";
import { update } from "@/lib/device/store";
import { getToday } from "@/lib/device/today";
import { useI18n } from "@/lib/i18n/client";
import styles from "./settings.module.css";

/** Where the plans are, and how to keep a copy of them. */
export function StorageSettings({ goals, share }: Pick<DeviceState, "goals" | "share">) {
  const { t } = useI18n();
  const words = t.settings;
  const picker = useRef<HTMLInputElement>(null);
  const { isPending, run } = useAction();

  function save() {
    const url = URL.createObjectURL(new Blob([writeBackup(goals)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${t.appName}-${getToday()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function open(event: ChangeEvent<HTMLInputElement>) {
    const field = event.target;
    const file = field.files?.[0];
    if (!file) return;
    run(async () => {
      const text = await file.text();
      // So that picking the same file again counts as a change.
      field.value = "";
      let found;
      try {
        found = readBackup(text);
      } catch {
        return notify(words.notBackup);
      }
      await update((state) => bringIn(state, found));
      notify(words.restored(found.length));
    });
  }

  return (
    <section aria-labelledby="storage">
      <div className="section-head">
        <h2 id="storage">{words.storage}</h2>
      </div>
      <p>{words.storageHint}</p>
      <SafariHint />
      <div className={styles.group}>
        <div className={styles.buttons}>
          {goals.size > 0 && (
            <button type="button" className="button compact" onClick={save}>
              {words.backup}
            </button>
          )}
          <button
            type="button"
            className="button compact"
            disabled={isPending}
            onClick={() => picker.current?.click()}
          >
            {words.restore}
          </button>
          <input ref={picker} type="file" accept="application/json,.json" hidden onChange={open} />
          {/* With an account, logging out offers this and first makes sure that nothing gets lost. */}
          {goals.size > 0 && !share && (
            <Confirm
              label={words.erase}
              question={words.eraseAsk}
              answers={[
                {
                  label: words.erase,
                  action: () => update((state) => ({ ...EMPTY, clock: state.clock, oldCopy: state.oldCopy })),
                  isDanger: true,
                },
              ]}
            />
          )}
        </div>
        {goals.size > 0 && <p className="soft small">{words.backupHint}</p>}
      </div>
    </section>
  );
}
