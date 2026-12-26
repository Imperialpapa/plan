"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

type InPageLinkProps = Omit<ComponentProps<typeof Link>, "href" | "prefetch" | "onNavigate"> & { href: string };

/**
 * For links that lead to the page they are on, with another date or year. The
 * plans are on the device, so the page has all it needs: only the address
 * changes, and nothing is asked of the server.
 */
export function InPageLink({ href, ...props }: InPageLinkProps) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        event.preventDefault();
        window.history.pushState(null, "", href);
      }}
    />
  );
}
