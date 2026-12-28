import { EFFECTIVE_FROM, Facts, OPERATOR } from "./facts";

/* The same policy as ko.tsx, in English. */

export function PolicyEn() {
  return (
    <>
      <p className="soft">Plan, in effect from {EFFECTIVE_FROM.en}</p>
      <p>
        Plan is a free web app for setting yearly, monthly and daily goals and keeping track of them. It is run from Korea
        by {OPERATOR.name} (&ldquo;the operator&rdquo;). This policy explains how your personal data is handled, as Article 30 of the Korean Personal
        Information Protection Act (PIPA) requires. If the two versions differ, the Korean one applies.
      </p>

      <h2>In short</h2>
      <ul>
        <li>Goals and entries are stored on your device. Without an account they are never sent to the server.</li>
        <li>
          With an account, the server keeps your email, your login details and goals that were encrypted on your device. The
          operator can&rsquo;t open the encrypted goals.
        </li>
        <li>When you open a page, your IP address and browser details appear in the access log of the host (Vercel).</li>
        <li>There are no advertising or analytics tools, and nothing is passed on to third parties.</li>
        <li>
          Vercel (hosting), Databricks (the Neon database) and Google (Gmail, for mail to the operator) process data for the
          app, all three outside Korea.
        </li>
      </ul>

      <h2>1. What it is used for</h2>
      <ul>
        <li>Accounts and logging in: telling accounts apart and keeping you logged in</li>
        <li>Sharing between devices: holding encrypted goals and passing them to your other devices</li>
        <li>Security and operation: limiting attempts to guess passwords and finding the cause of errors</li>
        <li>Questions and requests: reading and answering mail sent to the operator</li>
      </ul>
      <p>It is not used for advertising, marketing or analysing what you do.</p>

      <h2>2. What is processed</h2>
      <p>
        All of this is needed to provide the service you ask for (PIPA Article 15(1)4, entering into and performing a
        contract), so no separate consent is asked for. Mail to the operator is processed under Article 15(1)2 (a legal duty)
        if it is a request about personal data, and otherwise under Article 15(1)6 (the legitimate interest in reading and
        answering it).
      </p>
      <Facts
        rows={[
          [
            "When you sign up",
            "Your email, a login check (made from your password on your device, then scrambled again by the server), a random account id, and the date",
          ],
          ["When you log in", "A random value that keeps you logged in, when you logged in, when it was last extended and when it runs out"],
          [
            "When you share goals",
            "Goals and entries encrypted on your device, the encrypted key, how often they changed and when they last did",
          ],
          [
            "When you try to sign up or log in",
            "Your IP address, scrambled with a secret only the server knows, the number of attempts and the time of the last one",
          ],
          [
            "When you open a page, even without an account",
            "Your IP address, the time, details of your browser and device, and the address you asked for. The host writes these to its access log. The address can contain the date you are looking at or a random id that tells goals apart, but never a goal's title or contents",
          ],
          ["When you write to the operator", "Your email address, any name and contact details you give, the message and its attachments"],
        ]}
      />
      <h3>What is never sent to the server</h3>
      <ul>
        <li>Goals and entries of people without an account</li>
        <li>Goals kept on “This device only”</li>
        <li>
          Your password (except when you log in to an older account, see section 14), and the key that opens your encrypted
          goals in its original form
        </li>
      </ul>
      <p>
        The operator can&rsquo;t read shared goals either, but can see the size of the encrypted data and when it changed.
      </p>

      <h2>3. How long it is kept</h2>
      <Facts
        rows={[
          ["Account and encrypted goals", "Until you delete the account in the settings. They are deleted at once."],
          [
            "Database restore history",
            "Kept to recover from mistakes and failures. Deleted data can remain in it for up to 6 hours.",
          ],
          [
            "Login",
            "Until you log out, or 90 days after it was last extended. Logins that ran out are deleted when the next login comes in.",
          ],
          ["Login attempts", "One hour from the last attempt. They are deleted when the next attempt comes in after that."],
          [
            "Access log (Vercel)",
            "For its free plan, Vercel states 1 hour for request logs and 12 hours for observability data. How long it keeps them internally is not published.",
          ],
          [
            "Mail to the operator",
            "One year from the final answer, in case you write about the same matter again. After that it is deleted from the mailbox and its trash.",
          ],
        ]}
      />

      <h2>4. How it is deleted</h2>
      <p>
        Once it is no longer kept, data is deleted from the database without delay. Goals and entries on your device are yours
        to delete: choose “Delete everything” or “Log out, delete plans” in the settings, or clear this site&rsquo;s data in
        your browser.
      </p>

      <h2>5. Third parties</h2>
      <p>Personal data is not provided to third parties.</p>

      <h2>6. Companies that process data for the app</h2>
      <Facts
        rows={[
          ["Vercel Inc.", "Hosting of the pages and the server, and the access log"],
          ["Databricks, Inc.", "The database (Neon) and its restore history"],
          ["Google LLC", "Receiving and storing mail sent to the operator (Gmail)"],
        ]}
      />

      <h2>7. Transfer outside Korea</h2>
      <p>
        To perform the contract with you, processing and storage are entrusted to companies outside Korea. This is disclosed
        under PIPA Article 28-8(1)3. The storage of mail to the operator (Gmail) is disclosed in the same way.
      </p>
      <h3>Vercel Inc.</h3>
      <Facts
        rows={[
          ["Contact", "privacy@vercel.com"],
          ["Countries", "Singapore (the server), United States (the company and its main facilities). Page files come from a server near you"],
          ["Data", "Everything in section 2 passes through; the access log is kept"],
          ["When and how", "Each time you open a page, sign up, log in or share, over an encrypted connection (HTTPS)"],
          ["Purpose", "Hosting and security"],
          ["Kept for", "As stated for the access log in section 3"],
        ]}
      />
      <h3>Databricks, Inc. (Neon)</h3>
      <Facts
        rows={[
          ["Contact", "privacy@databricks.com"],
          ["Countries", "Singapore (where the database is), United States (where the company is)"],
          ["Data", "Account, login, encrypted goals and login attempts"],
          ["When and how", "Each time you sign up, log in or share, over an encrypted connection"],
          ["Purpose", "Storing the database"],
          ["Kept for", "As stated in section 3"],
        ]}
      />
      <h3>Google LLC (Gmail)</h3>
      <Facts
        rows={[
          ["Contact", "As described in Google's privacy policy, policies.google.com/privacy"],
          [
            "Countries",
            "United States (where the company is) and the countries where Google runs data centres. Which of them a message is stored in is not published",
          ],
          ["Data", "Mail sent to the operator"],
          ["When and how", "By email, when you write to the operator"],
          ["Purpose", "Receiving and storing the mail"],
          ["Kept for", "As stated for mail to the operator in section 3"],
        ]}
      />
      <h3>If you don&rsquo;t want this</h3>
      <p>
        Without an account, or once you delete it, nothing goes to the database. Everything still works on a single device,
        except sharing between devices. Nothing goes to Google unless you write to the operator, and you can delete your plans
        and your account in the app without writing. The access log is needed to show you the pages, so it can&rsquo;t be refused
        separately; the way to avoid it is not to use the app.
      </p>

      <h2>8. Cookies and browser storage</h2>
      <Facts
        rows={[
          ["Login cookie", "Keeps a device with an account logged in. It is called __Secure-better-auth.session_token and lasts 90 days."],
          ["Language cookie", "Remembers the language you picked. It is called locale and lasts one year."],
          [
            "Browser storage (IndexedDB)",
            "Holds your goals and entries, the email of the account you share with, and the key to your encrypted goals, on your device. It is called plan.",
          ],
          [
            "Browser storage (Cache Storage)",
            "Keeps the app's screens on your device, so that it opens without a connection. They are the same for everyone and contain no personal data. The names are fonts and one that starts with screens-.",
          ],
        ]}
      />
      <p>
        You can block or clear cookies and site data in your browser. If you block them, plans can&rsquo;t be saved and the app
        doesn&rsquo;t work. If you clear them, the plans on that device are deleted too. No cookies are used for advertising or
        analysing behaviour.
      </p>

      <h2>9. Your rights</h2>
      <ul>
        <li>You can view, change, delete and export your goals and entries yourself in the app.</li>
        <li>You can delete your account at any time in the settings, without entering the password again.</li>
        <li>
          For any other request to access, correct, delete or stop processing your data, use the contact in section 12. You, or
          someone acting for you, will get an answer within 10 days.
        </li>
        <li>The operator can&rsquo;t open encrypted goals, and so can&rsquo;t look anything up in them or change them for you.</li>
      </ul>

      <h2>10. Children under 14</h2>
      <p>Children under 14 can&rsquo;t sign up. If an account turns out to belong to one, it is deleted without delay.</p>

      <h2>11. How it is protected</h2>
      <ul>
        <li>Shared goals are encrypted on your device before they are sent (AES-256-GCM).</li>
        <li>
          Their key is protected by another one made from your password, with many rounds that make guessing slow
          (PBKDF2-SHA-256, 600,000 rounds).
        </li>
        <li>Your password is never sent, and the server stores even the login check in scrambled form.</li>
        <li>All connections are encrypted (HTTPS), and many login attempts in a short time are blocked for a while.</li>
        <li>No IP address or browser details are stored with your account.</li>
      </ul>

      <h2>12. Who is responsible</h2>
      <Facts
        rows={[
          ["Name", `${OPERATOR.name} (the operator)`],
          ["Contact", <a key="mail" href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>],
        ]}
      />

      <h2>13. Where to get help</h2>
      <p>These Korean authorities help with privacy complaints.</p>
      <Facts
        rows={[
          ["Personal Information Dispute Mediation Committee", "1833-6972, www.kopico.go.kr"],
          ["Privacy Infringement Report Center (KISA)", "118, privacy.kisa.or.kr"],
          ["National Police Agency", "182, ecrm.police.go.kr"],
          ["Supreme Prosecutors’ Office", "1301, www.spo.go.kr"],
        ]}
      />

      <h2>14. Older accounts</h2>
      <p>
        Before the app changed on 26 December 2026, plans were stored on the server. Accounts made back then may still hold a
        name, an email, goals and entries that are not encrypted, and the IP address and browser details of logins. When you
        open the app on a device that is logged in, the plans move to that device, and “Delete from the server” deletes them
        together with the account at once. On a device that is logged out, you log in the old way to move the plans. Only then
        is the password itself sent to the server, over an encrypted connection (HTTPS).
      </p>

      <h2>15. Changes</h2>
      <p>If this policy changes, the changes and the date they take effect are announced on this page beforehand.</p>
      <Facts
        rows={[
          [
            EFFECTIVE_FROM.en,
            "The app is called Plan instead of Notch, and section 8 lists the screens kept on your device. The personal data that is processed stays the same.",
          ],
          ["28 December 2026", "The first policy in effect."],
        ]}
      />
    </>
  );
}
