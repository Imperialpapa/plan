"use client";

import { useEffect, useState } from "react";
import styles from "./notices.module.css";

const EVENT = "app:notice";

/** Shows a short message at the bottom of the screen. */
export const notify = (message: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: message }));

export function Notices() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const show = (event: Event) => {
      setMessage((event as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(""), 6000);
    };
    window.addEventListener(EVENT, show);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(EVENT, show);
    };
  }, []);

  return (
    <div role="status" className={styles.region}>
      {message && <p className={styles.notice}>{message}</p>}
    </div>
  );
}
