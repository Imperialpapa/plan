import { z } from "zod";
import { getSharer } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { answer, guarded } from "@/lib/respond";
import { deleteLocked, listLocked, readLocked } from "@/lib/vault";

/*
 * Copies from before the password was reset by mail. The device tries to open
 * their keys first and then asks for the contents of the ones it can open.
 */

const idOf = (request: Request) => z.uuid().safeParse(new URL(request.url).searchParams.get("id")).data;

export const GET = guarded(async (request) => {
  const login = await getSharer(request);
  if (!login) return answer({}, 401);
  const db = await getDb();
  if (!new URL(request.url).searchParams.has("id")) return answer({ copies: await listLocked(db, login.user.id) });
  const id = idOf(request);
  const data = id ? await readLocked(db, login.user.id, id) : null;
  return data === null ? answer({}, 404) : answer({ data });
});

export const DELETE = guarded(async (request) => {
  const login = await getSharer(request);
  if (!login) return answer({}, 401);
  const id = idOf(request);
  if (!id) return answer({}, 400);
  await deleteLocked(await getDb(), login.user.id, id);
  return answer({});
});
