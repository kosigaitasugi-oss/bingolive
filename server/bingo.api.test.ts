import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { draws, games, players } from "../drizzle/schema";
import { TRPCError } from "@trpc/server";
import {
  createGame,
  drawNumber,
  getState,
  joinGame,
  resetGame,
  setPlayerMark,
} from "./bingo";
import { getDb } from "./db";
import { appRouter } from "./routers";

const createdGames: string[] = [];

async function db() {
  const d = await getDb();
  if (!d) throw new Error("DB not available");
  return d;
}

async function newGame() {
  const g = await createGame();
  createdGames.push(g.gameId);
  return g;
}

afterAll(async () => {
  const d = await getDb();
  if (!d) return;
  for (const id of createdGames) {
    await d.delete(draws).where(eq(draws.gameId, id));
    await d.delete(players).where(eq(players.gameId, id));
    await d.delete(games).where(eq(games.id, id));
  }
});

describe("bingo flow", () => {
  it("抽選は重複せず、ホスト以外は抽選できない", async () => {
    const { gameId, hostToken } = await newGame();
    const seen = new Set<number>();
    for (let i = 0; i < 10; i++) {
      const n = await drawNumber(gameId, hostToken);
      expect(n).not.toBeNull();
      expect(seen.has(n!)).toBe(false);
      seen.add(n!);
    }
    await expect(drawNumber(gameId, "wrong-token-0000000000")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const state = await getState(gameId, hostToken);
    expect(state.isHost).toBe(true);
    expect(state.drawnNumbers).toHaveLength(10);
    expect(state.remaining).toBe(65);
  });

  it("参加するとカードが付与され、マーク色が循環する", async () => {
    const { gameId } = await newGame();
    const { playerId, state } = await joinGame(gameId, " ゆうき ", "sakura");
    expect(state.totalPlayers).toBe(1);
    expect(state.players[0]).toMatchObject({ id: playerId, name: "ゆうき", theme: "sakura" });

    const first = await setPlayerMark(gameId, playerId, 3);
    expect(first.color).toBe("red");
    const second = await setPlayerMark(gameId, playerId, 3);
    expect(second.color).toBe("red");
    expect(second.alreadyConfirmed).toBe(true);

    const d = await db();
    const row = await d.select().from(players).where(eq(players.id, playerId));
    expect(row[0]?.marks).toMatchObject({ "3": "red" });
  });

  it("行が揃うとビンゴ者として名前が返る", async () => {
    const { gameId, hostToken } = await newGame();
    const { playerId } = await joinGame(gameId, "さくら", "navy");
    const d = await db();
    const row = (await d.select().from(players).where(eq(players.id, playerId)))[0]!;
    const topRow = row.card.slice(0, 5).filter((n): n is number => n !== null);

    for (const n of topRow.slice(0, 4)) {
      await d.insert(draws).values({ gameId, number: n });
    }
    let state = await getState(gameId, hostToken);
    expect(state.bingoWinners).toHaveLength(0);

    await d.insert(draws).values({ gameId, number: topRow[4] });
    state = await getState(gameId, hostToken);
    expect(state.bingoWinners).toEqual([{ id: playerId, name: "さくら", order: 1 }]);
    expect(state.players[0].bingoLines).toContainEqual([0, 1, 2, 3, 4]);
  });

  it("リセットで新しいゲームコードになり、履歴は引き継がない", async () => {
    const { gameId, hostToken } = await newGame();
    await joinGame(gameId, "テスト", "mint");
    const next = await resetGame(gameId, hostToken);
    createdGames.push(next.gameId);
    expect(next.gameId).not.toBe(gameId);
    const state = await getState(next.gameId);
    expect(state.totalPlayers).toBe(0);
    expect(state.drawnNumbers).toHaveLength(0);
  });
});

describe("tRPC bingo router", () => {
  it("create → state → join が API 経由で動く", async () => {
    const caller = appRouter.createCaller({ user: null } as never);
    const { gameId, hostToken } = await caller.bingo.create();
    createdGames.push(gameId);

    await caller.bingo.draw({ gameId, hostToken });
    const state = await caller.bingo.state({ gameId, hostToken });
    expect(state.isHost).toBe(true);
    expect(state.drawnNumbers).toHaveLength(1);

    const joined = await caller.bingo.join({ gameId: gameId.toLowerCase(), name: "みどり", theme: "neon" });
    const me = await caller.bingo.me({ gameId, playerId: joined.playerId });
    expect(me.name).toBe("みどり");
    expect(me.card).toHaveLength(25);

    await expect(caller.bingo.state({ gameId: "ZZZZZZ" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.bingo.join({ gameId, name: " ", theme: "neon" })).rejects.toBeInstanceOf(TRPCError);
  });
});
