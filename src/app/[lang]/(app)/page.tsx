import { Suspense } from "react";
import { LateNotice } from "@/components/late-notice";
import { Today } from "./today";
import styles from "./today.module.css";

export default function TodayPage() {
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <Today />
    </Suspense>
  );
}

function TodaySkeleton() {
  return (
    <>
      <div className="bones" aria-hidden="true">
        <div className={styles.tapeBone} />
        <div className={`wrap ${styles.page}`}>
          <div className={styles.dayColumn}>
            <div className="bone" style={{ height: 44, width: "60%" }} />
            <div className="bone" style={{ height: 240 }} />
          </div>
          <div className={styles.planColumn}>
            <div className="bone" style={{ height: 320 }} />
          </div>
        </div>
      </div>
      <LateNotice className="wrap page" />
    </>
  );
}
