import "server-only";
import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { lt } from "drizzle-orm";
import { createAttemptCounter } from "./attempts";
import { type Db, getDb } from "./db";
import { account, rateLimit, session, user, verification } from "./db/schema";

/** What a device sends in place of the password, see lib/share/crypto: 32 bytes as text. */
const LOGIN_SECRET = /^[A-Za-z0-9+/]{43}=$/;

/**
 * Accounts exist only to share plans between one person's devices, so they
 * hold as little as possible: an email, a hash of the login secret and the
 * sessions. No name, no addresses and no browsers.
 */
function createAuth(db: Db) {
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification, rateLimit },
    }),
    emailAndPassword: { enabled: true },
    user: { deleteUser: { enabled: true } },
    session: {
      // Counted from the last time the device got in touch.
      expiresIn: 90 * 24 * 60 * 60,
      // Deleting the account needs no password: someone who forgot it can still start over, and the plans
      // stay on the devices.
      freshAge: 0,
    },
    databaseHooks: {
      user: { create: { before: async (data) => ({ data: { ...data, name: "", image: null } }) } },
      session: {
        create: {
          before: async (data) => {
            // Logins that ran out go away as new ones come in.
            await db.delete(session).where(lt(session.expiresAt, new Date()));
            return { data: { ...data, ipAddress: null, userAgent: null } };
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // A page left open since before the plans moved to the devices would send the password itself.
        if (ctx.path === "/sign-up/email" && !LOGIN_SECRET.test(String(ctx.body?.password))) {
          throw new APIError("BAD_REQUEST", { message: "Reload the page and try again.", code: "OUTDATED_PAGE" });
        }
      }),
    },
    // Leaves unexpected errors to the route, which keeps emails out of the log.
    onAPIError: { throw: true },
    rateLimit: { customStorage: createAttemptCounter(db, process.env.BETTER_AUTH_SECRET ?? "") },
    plugins: [nextCookies()],
  });
}

let auth: Promise<ReturnType<typeof createAuth>> | undefined;

/** Created on first use, so building the app never opens the database. */
export function getAuth() {
  auth ??= getDb()
    .then(createAuth)
    .catch((error) => {
      auth = undefined;
      throw error;
    });
  return auth;
}

/** Who sent this request, or null for someone who isn't logged in. */
export async function getUser(request: Request) {
  const found = await (await getAuth()).api.getSession({ headers: request.headers });
  return found?.user ?? null;
}
