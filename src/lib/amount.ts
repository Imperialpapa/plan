import { AMOUNT_MAX } from "./limits";

/** Reads a typed amount such as "1,000" or "2.5". Returns null when it is not one. */
export function parseAmount(text: string): number | null {
  const plain = text.replace(/[,\s]/g, "");
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(plain)) return null;
  const amount = Number(plain);
  return amount <= AMOUNT_MAX ? amount : null;
}
