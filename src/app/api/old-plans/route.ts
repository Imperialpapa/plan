import { getAuth, getUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hasAccount, isOldAccount, readOldPlans } from "@/lib/old-plans";
import { answer, guarded } from "@/lib/respond";

/*
 * For accounts from the time when plans were kept on the server: hands the
 * plans over to the device and, once the person says so, deletes them here
 * together with the account.
 */

export const GET = guarded(async (request) => {
  const user = await getUser(request);
  if (!user) return answer({}, 401);
  if (!isOldAccount(user)) return answer({}, 404);
  return answer({ userId: user.id, email: user.email, goals: await readOldPlans(await getDb(), user.id) });
});

export const DELETE = guarded(async (request) => {
  const id = request.headers.get("Plan-User") ?? "";
  const user = await getUser(request);
  if (user?.id === id && isOldAccount(user)) {
    await (await getAuth()).api.deleteUser({ headers: request.headers, body: {} });
    return answer({});
  }
  // Another of the person's devices may have deleted it already. Ids can't be guessed, so this gives nothing away.
  return answer({}, (await hasAccount(await getDb(), id)) ? 401 : 404);
});
