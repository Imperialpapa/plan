import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { z } from "zod";
import { type Db, getDb } from "./db";
import { account, rateLimit, session, user, verification } from "./db/schema";
import { LOCALES } from "./i18n/config";
import { PASSWORD_MIN } from "./limits";

function createAuth(db: Db) {
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification, rateLimit },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: PASSWORD_MIN },
    user: {
      additionalFields: {
        locale: { type: "string", required: false, validator: { input: z.enum(LOCALES).nullable() } },
      },
      deleteUser: { enabled: true },
    },
    // Rendering a page can't renew the cookie, so this is how long a device stays logged in.
    session: { expiresIn: 90 * 24 * 60 * 60 },
    // Counters live in the database so every server instance shares them.
    rateLimit: { storage: "database" },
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
