import {
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import type { CardCells, Marks } from "../shared/bingo";

/**
 * Core user table backing auth flow.
 * Extend this file with your own feature tables as your product grows.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  teamRole: varchar("teamRole", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** 1 回のビンゴ大会。ホストが開始し、リセットすると新しい行として作り直す。 */
export const games = mysqlTable("games", {
  id: varchar("id", { length: 12 }).primaryKey(),
  hostToken: varchar("hostToken", { length: 64 }).notNull(),
  /** リセットで作り直した元のゲーム (履歴用) */
  previousId: varchar("previousId", { length: 12 }),
  /** リセットされた旧ゲームの終了日時。null は開催中。 */
  endedAt: timestamp("endedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Game = typeof games.$inferSelect;

export const players = mysqlTable(
  "players",
  {
    id: varchar("id", { length: 32 }).primaryKey(),
    gameId: varchar("gameId", { length: 12 }).notNull(),
    name: varchar("name", { length: 30 }).notNull(),
    theme: varchar("theme", { length: 32 }).notNull(),
    card: json("card").$type<CardCells>().notNull(),
    marks: json("marks").$type<Marks>().notNull(),
    lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  t => [index("players_game_idx").on(t.gameId)]
);

export type Player = typeof players.$inferSelect;

export const draws = mysqlTable(
  "draws",
  {
    id: int("id").autoincrement().primaryKey(),
    gameId: varchar("gameId", { length: 12 }).notNull(),
    number: int("number").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  t => [
    uniqueIndex("draws_game_number_idx").on(t.gameId, t.number),
    index("draws_game_idx").on(t.gameId),
  ]
);

export type Draw = typeof draws.$inferSelect;
