import { getSharer } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { answer, guarded } from "@/lib/respond";
import { readVault, vaultInputSchema, writeVault } from "@/lib/vault";

/*
 * Passes the encrypted copy between one person's devices. Everything in it was
 * encrypted on the device, so there is nothing here to look at or to check.
 */

export const GET = guarded(async (request) => {
  const login = await getSharer(request);
  if (!login) return answer({}, 401);
  const since = Number(new URL(request.url).searchParams.get("since"));
  const found = await readVault(await getDb(), login.user.id, Number.isInteger(since) ? since : 0);
  // A device may still run the app from before 30 December 2026, which doesn't send this header. It would delete
  // every goal that isn't in a copy that started over. Opening the app again brings the current one.
  if (found.firstVersion && !request.headers.has("Plan-App")) return answer({}, 409);
  return answer(found);
});

export const PUT = guarded(async (request) => {
  const login = await getSharer(request);
  if (!login) return answer({}, 401);
  const input = vaultInputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return answer({}, 400);
  const version = await writeVault(await getDb(), login.user.id, input.data);
  return version === null ? answer({}, 409) : answer({ version });
});
