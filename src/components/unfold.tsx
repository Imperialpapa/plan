"use client";

import { type ReactNode, useLayoutEffect, useState } from "react";

type UnfoldProps = {
  label: string;
  className?: string;
  children: (close: { done: () => void; cancel: () => void }) => ReactNode;
};

/** A button that gives way to a question or a form, right where it is. */
export function Unfold({ label, className = "button compact", children }: UnfoldProps) {
  const [stage, setStage] = useState<"start" | "open" | "cancelled">("start");

  // The page may be kept in memory after leaving; don't come back to an open question.
  useLayoutEffect(() => () => setStage("start"), []);

  if (stage === "open") return children({ done: () => setStage("start"), cancel: () => setStage("cancelled") });
  return (
    <button type="button" className={className} autoFocus={stage === "cancelled"} onClick={() => setStage("open")}>
      {label}
    </button>
  );
}
