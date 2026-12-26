import { getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { answer, guarded } from "@/lib/respond";
import { readVault, vaultInputSchema, writeVault } from "@/lib/vault";

/*
 * Passes the encrypted copy between one person's devices. Everything in it was
 * encrypted on the device, so there is nothing here to look at or to check.
 *
 * The device says which account it shares through (Plan-User). If someone else
 * has logged in there since, the two differ and nothing gets mixed up.
 */

export const GET = guarded(async (request) => {
  const user = await getUser(request);
  if (!user || user.id !== request.headers.get("Plan-User")) return answer({}, 401);
  const since = Number(new URL(request.url).searchParams.get("since"));
  return answer(await readVault(await getDb(), user.id, Number.isInteger(since) ? since : 0));
});

export const PUT = guarded(async (request) => {
  const user = await getUser(request);
  if (!user || user.id !== request.headers.get("Plan-User")) return answer({}, 401);
  const input = vaultInputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return answer({}, 400);
  const version = await writeVault(await getDb(), user.id, input.data);
  return version === null ? answer({}, 409) : answer({ version });
});
