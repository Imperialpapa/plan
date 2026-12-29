import { getSharer } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { answer, guarded } from "@/lib/respond";
import { newKeyInputSchema, replaceVault } from "@/lib/vault";

/* The copy, encrypted anew for a new password. The password can change in the same step. */
export const PUT = guarded(async (request) => {
  const login = await getSharer(request);
  if (!login) return answer({}, 401);
  const input = newKeyInputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return answer({}, 400);
  const version = await replaceVault(await getDb(), login.user.id, login.session.id, input.data);
  return version === null ? answer({}, 409) : answer({ version });
});
