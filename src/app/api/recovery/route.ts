import { z } from "zod";
import { getSharer } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { secretSchema } from "@/lib/password";
import { dropRecovery, findByLink, keepRecovery, keepSchema, recover, recoverSchema } from "@/lib/recovery";
import { answer, guarded } from "@/lib/respond";

/* The recovery link: made and dropped by a device that is logged in, and used by one that isn't. */

const bodyOf = (request: Request) => request.json().catch(() => null);

export const PUT = guarded(async (request) => {
  const login = await getSharer(request);
  if (!login) return answer({}, 401);
  const input = keepSchema.safeParse(await bodyOf(request));
  if (!input.success) return answer({}, 400);
  return (await keepRecovery(await getDb(), login.user.id, input.data)) ? answer({}) : answer({}, 409);
});

export const DELETE = guarded(async (request) => {
  const login = await getSharer(request);
  if (!login) return answer({}, 401);
  await dropRecovery(await getDb(), login.user.id);
  return answer({});
});

/** Asks what a link belongs to. Not a GET, so that the secret doesn't end up in the access log. */
export const POST = guarded(async (request) => {
  const input = z.object({ secret: secretSchema }).safeParse(await bodyOf(request));
  if (!input.success) return answer({}, 400);
  const found = await findByLink(await getDb(), input.data.secret);
  return found ? answer(found) : answer({}, 404);
});

export const PATCH = guarded(async (request) => {
  const input = recoverSchema.safeParse(await bodyOf(request));
  if (!input.success) return answer({}, 400);
  return (await recover(await getDb(), input.data)) ? answer({}) : answer({}, 409);
});
