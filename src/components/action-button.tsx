"use client";

import type { ReactNode } from "react";
import { useAction } from "./use-action";

type ActionButtonProps = { action: () => Promise<unknown>; className?: string; children: ReactNode };

/** A button that can't be pressed again until what it started is done. */
export function ActionButton({ action, className = "button compact", children }: ActionButtonProps) {
  const { isPending, run } = useAction();
  return (
    <button type="button" className={className} disabled={isPending} onClick={() => run(action)}>
      {children}
    </button>
  );
}
