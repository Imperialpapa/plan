import { notFound } from "next/navigation";

// This page never renders anything of its own, so there is nothing to show instantly.
export const instant = false;

/** Catches every unknown address so it gets the translated not-found page. */
export default function Missing() {
  notFound();
}
