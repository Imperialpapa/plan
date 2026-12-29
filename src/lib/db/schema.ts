import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Kind, Metric } from "../plan";
import type { Recovery } from "../share/crypto";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* ---- Accounts: the tables Better Auth expects ---- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  /** Always empty: the app doesn't ask for a name. Accounts from before the plans moved to the devices have one. */
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  /** No longer used. The language is kept on the device. */
  locale: text("locale"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Left empty on purpose, see lib/auth. */
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  /** A scrambled address, see lib/attempts. */
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ---- Shared copies ---- */

/** Goals people share between their own devices, encrypted there. The server can't open them. */
export const vaults = pgTable("vaults", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Goes up by one with every change, so no device overwrites a change it hasn't seen. */
  version: integer("version").notNull(),
  /** The key to `data`, protected by a key made from the person's password. */
  protectedKey: text("protected_key").notNull(),
  data: text("data").notNull(),
  /** Set while there is a recovery link: a digest of the secret in it, and what it needs to open `data`. */
  recoveryHash: text("recovery_hash").unique(),
  recovery: jsonb("recovery").$type<Recovery>(),
  /** Later than 1 when the copy before was set aside. For devices that only knew that one, this one is new. */
  firstVersion: integer("first_version").notNull().default(1),
  updatedAt: updatedAt(),
});

/**
 * Copies that couldn't be opened any more after the password was reset by mail.
 * They wait for the earlier password, or for the recovery link made for them.
 */
export const lockedCopies = pgTable(
  "locked_copies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    protectedKey: text("protected_key").notNull(),
    data: text("data").notNull(),
    recoveryHash: text("recovery_hash").unique(),
    recovery: jsonb("recovery").$type<Recovery>(),
    lockedAt: timestamp("locked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("locked_copies_user_idx").on(t.userId)],
);

/* ---- Plans from before they moved to the devices. Read once to take them over, never written. ---- */

export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => goals.id, { onDelete: "set null" }),
    kind: text("kind").$type<Kind>().notNull(),
    title: text("title").notNull(),
    note: text("note").notNull().default(""),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    repeatDays: smallint("repeat_days").notNull().default(0),
    metric: text("metric").$type<Metric>().notNull().default("check"),
    target: numeric("target", { precision: 18, scale: 2, mode: "number" }),
    unit: text("unit").notNull().default(""),
    closedOn: date("closed_on", { mode: "string" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("goals_user_idx").on(t.userId),
    index("goals_parent_idx").on(t.parentId),
    check("goals_kind_check", sql`${t.kind} in ('year', 'month', 'day', 'event')`),
    check("goals_metric_check", sql`${t.metric} in ('check', 'count', 'children')`),
    check("goals_period_check", sql`${t.endDate} >= ${t.startDate}`),
    check("goals_target_check", sql`${t.metric} <> 'count' or ${t.target} > 0`),
  ],
);

export const checkins = pgTable(
  "checkins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    amount: numeric("amount", { precision: 18, scale: 2, mode: "number" }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("checkins_goal_date_idx").on(t.goalId, t.date),
    index("checkins_user_idx").on(t.userId),
    check("checkins_amount_check", sql`${t.amount} > 0`),
  ],
);
