import "server-only";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "./auth";
import { TIME_ZONE_COOKIE } from "./cookies";
import { isTimeZone, todayIn } from "./dates";
import { getDb } from "./db";
import { buildPlan } from "./plan";
import { loadGoals } from "./store";

export const getSession = cache(async () => {
  const requestHeaders = await headers();
  // Ask the database only during a real visit. Prefetching a page doesn't wait for the answer, so the
  // server could be put to sleep with a half-open connection, and the query would fail when it wakes up.
  await io();
  return (await getAuth()).api.getSession({ headers: requestHeaders });
});

/** The signed-in person. Sends everyone else to the login page. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session.user;
}

/** Today on the person's own calendar. */
export const getToday = cache(async () => {
  const timeZone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  // Read the clock while answering a request, never while preparing a page ahead of time.
  await io();
  return todayIn(isTimeZone(timeZone) ? timeZone : "Asia/Seoul");
});

export const getPlan = cache(async () => {
  const user = await requireUser();
  const { goals, checkins } = await loadGoals(await getDb(), user.id);
  return buildPlan(goals, checkins);
});
