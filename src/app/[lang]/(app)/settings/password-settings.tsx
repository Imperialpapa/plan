"use client";

import { useState } from "react";
import { Confirm } from "@/components/confirm";
import { notify } from "@/components/notices";
import { PasswordForm } from "@/components/password-form";
import { MadeLink } from "@/components/recovery-link";
import { Unfold } from "@/components/unfold";
import type { Share } from "@/lib/device/state";
import { useI18n } from "@/lib/i18n/client";
import { useCanRecover } from "@/lib/share/offered";
import { dropRecoveryLink, makeRecoveryLink } from "@/lib/share/recovery";
import { changePassword } from "@/lib/share/unlock";
import styles from "./settings.module.css";

/** Choosing a new password, and being ready for the day it is forgotten. */
export function PasswordSettings({ share }: { share: Share }) {
  const { t } = useI18n();
  const words = t.password;
  const canRecover = useCanRecover();
  return (
    <>
      <section aria-labelledby="password-settings">
        <div className="section-head">
          <h2 id="password-settings">{t.auth.password}</h2>
        </div>
        <p>{words.changeHint}</p>
        <Unfold label={words.change}>
          {({ done, cancel }) => (
            <PasswordForm
              email={share.email}
              isNew
              submitLabel={words.change}
              onSubmit={async (password) => {
                await changePassword(password);
                notify(words.changed);
                done();
              }}
              onCancel={cancel}
            />
          )}
        </Unfold>
      </section>
      {canRecover && <RecoverySettings share={share} />}
    </>
  );
}

function RecoverySettings({ share }: { share: Share }) {
  const words = useI18n().t.recovery;
  const [link, setLink] = useState<string | null>(null);
  return (
    <section aria-labelledby="recovery-settings">
      <div className="section-head">
        <h2 id="recovery-settings">{words.title}</h2>
      </div>
      {link ? (
        <MadeLink link={link} email={share.email} closeLabel={words.close} onClose={() => setLink(null)} />
      ) : (
        <>
          <p>{share.hasRecovery ? words.exists : words.about}</p>
          <div className={styles.buttons}>
            <Unfold label={share.hasRecovery ? words.remake : words.make}>
              {({ cancel }) => (
                <PasswordForm
                  email={share.email}
                  submitLabel={words.make}
                  onSubmit={async (password) => setLink(await makeRecoveryLink(password))}
                  onCancel={cancel}
                >
                  <p>{words.makeAsk}</p>
                </PasswordForm>
              )}
            </Unfold>
            {share.hasRecovery && (
              <Confirm
                label={words.drop}
                question={words.dropAsk}
                answers={[
                  {
                    label: words.drop,
                    action: async () => {
                      await dropRecoveryLink();
                      notify(words.dropped);
                    },
                    isDanger: true,
                  },
                ]}
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}
