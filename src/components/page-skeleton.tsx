import { LateNotice } from "./late-notice";

/** Holds the page's place while its content is on the way. */
export function PageSkeleton() {
  return (
    <>
      <div className="bones" aria-hidden="true">
        <div style={{ display: "grid", gap: 16 }}>
          <div className="bone" style={{ height: 28, width: "40%" }} />
          <div className="bone" style={{ height: 120 }} />
          <div className="bone" style={{ height: 120 }} />
        </div>
      </div>
      <LateNotice />
    </>
  );
}
