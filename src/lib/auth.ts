import "server-only";
import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { lt } from "drizzle-orm";
import { createAttemptCounter } from "./attempts";
import { type Db, getDb } from "./db";
import { account, rateLimit, session, user, verification } from "./db/schema";
import { dropResetTokens, secretSchema } from "./password";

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
    // Everything else goes with the account by itself.
    user: { deleteUser: { enabled: true, afterDelete: async ({ id }) => void (await dropResetTokens(db, id)) } },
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
        if (ctx.path === "/sign-up/email" && !secretSchema.safeParse(ctx.body?.password).success) {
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

/** The login a request comes with: the person and the session. Null for someone who isn't logged in. */
const getLogin = async (request: Request) => (await getAuth()).api.getSession({ headers: request.headers });

/** Who sent this request. */
export const getUser = async (request: Request) => (await getLogin(request))?.user ?? null;

/**
 * The same for a device that shares. It says which account it means
 * (Plan-User). If someone else has logged in there since, the two differ, and
 * null keeps everything from getting mixed up.
 */
export async function getSharer(request: Request) {
  const login = await getLogin(request);
  return login?.user.id === request.headers.get("Plan-User") ? login : null;
}
