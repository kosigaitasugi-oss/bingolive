import { TRPCError } from "@trpc/server";
import { and, asc, eq, isNull } from "drizzle-orm";
import { customAlphabet, nanoid } from "nanoid";
import { draws, games, players, type Player } from "../drizzle/schema";
import {
  MAX_NUMBER,
  findBingoLines,
  findReachLines,
  generateCard,
  generateGameCode,
  isCardThemeId,
  isMarkColor,
  sanitizeMarks,
  shuffle,
  type CardCells,
  type Marks,
} from "../shared/bingo";
import { getDb } from "./db";

const hostTokenId = customAlphabet(
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
  40
);

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "データベースに接続できません" });
  }
  return db;
}

export type PublicPlayer = {
  id: string;
  name: string;
  theme: string;
  bingoLines: number[][];
  reachLines: number[][];
  isBingo: boolean;
  bingoOrder: number | null;
  online: boolean;
};

export type GameState = {
  gameId: string;
  createdAt: Date;
  isHost: boolean;
  drawnNumbers: number[];
  remaining: number;
  players: PublicPlayer[];
  totalPlayers: number;
  bingoWinners: { id: string; name: string; order: number }[];
};

const ONLINE_WINDOW_MS = 30_000;

export async function createGame(previousId?: string) {
  const db = await requireDb();

  for (let attempt = 0; attempt < 8; attempt++) {
    const gameId = generateGameCode();
    const hostToken = hostTokenId();
    try {
      await db.insert(games).values({ id: gameId, hostToken, previousId: previousId ?? null });
      return { gameId, hostToken };
    } catch (error) {
      if (isDuplicate(error)) continue;
      throw error;
    }
  }
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "ゲームを作成できませんでした" });
}

function isDuplicate(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const c = current as { code?: unknown; errno?: unknown; cause?: unknown };
    if (c.code === "ER_DUP_ENTRY" || c.errno === 1062) return true;
    current = c.cause;
  }
  return false;
}

export async function getGame(gameId: string) {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(games)
    .where(and(eq(games.id, gameId), isNull(games.endedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function requireHost(gameId: string, hostToken: string) {
  const game = await getGame(gameId);
  if (!game) throw new TRPCError({ code: "NOT_FOUND", message: "ゲームが見つかりません" });
  if (!hostToken || game.hostToken !== hostToken) {
    throw new TRPCError({ code: "FORBIDDEN", message: "ホスト権限がありません" });
  }
  return game;
}

/** number はホスト画面で確定した番号。省略した場合はサーバーが選ぶ。 */
export async function drawNumber(gameId: string, hostToken: string, number?: number): Promise<number | null> {
  await requireHost(gameId, hostToken);
  const db = await requireDb();

  const existing = await db.select({ number: draws.number }).from(draws).where(eq(draws.gameId, gameId));
  const drawn = new Set(existing.map(r => r.number));
  const remaining: number[] = [];
  for (let n = 1; n <= MAX_NUMBER; n++) if (!drawn.has(n)) remaining.push(n);
  if (remaining.length === 0) return null;

  if (number !== undefined && !remaining.includes(number)) {
    throw new TRPCError({ code: "CONFLICT", message: "その番号はすでに抽選済みです" });
  }
  const picked = number ?? shuffle(remaining)[0];
  try {
    await db.insert(draws).values({ gameId, number: picked });
  } catch (error) {
    if (isDuplicate(error)) {
      throw new TRPCError({ code: "CONFLICT", message: "抽選が重複しました。もう一度お試しください" });
    }
    throw error;
  }
  return picked;
}

export async function resetGame(gameId: string, hostToken: string) {
  await requireHost(gameId, hostToken);
  const db = await requireDb();
  // 旧ゲームは終了扱いにして参加者が迷子にならないようにする
  await db.update(games).set({ endedAt: new Date() }).where(eq(games.id, gameId));
  return createGame(gameId);
}

async function loadGameState(gameId: string, hostToken?: string): Promise<GameState> {
  const game = await getGame(gameId);
  if (!game) throw new TRPCError({ code: "NOT_FOUND", message: "ゲームが見つかりません" });
  const db = await requireDb();
  const [drawRows, playerRows] = await Promise.all([
    db
      .select({ number: draws.number })
      .from(draws)
      .where(eq(draws.gameId, gameId))
      .orderBy(asc(draws.id)),
    db.select().from(players).where(eq(players.gameId, gameId)).orderBy(asc(players.createdAt)),
  ]);
  const isHost = !!hostToken && hostToken === game.hostToken;
  return computeState(game, isHost, drawRows.map(r => r.number), playerRows);
}

export async function getState(gameId: string, hostToken?: string) {
  return loadGameState(gameId, hostToken);
}

export async function joinGame(gameId: string, name: string, theme: string) {
  const game = await getGame(gameId);
  if (!game) throw new TRPCError({ code: "NOT_FOUND", message: "ゲームが見つかりません" });
  if (!isCardThemeId(theme)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "カードデザインが不正です" });
  }
  const trimmed = name.trim();
  if (!trimmed) throw new TRPCError({ code: "BAD_REQUEST", message: "名前を入力してください" });

  const db = await requireDb();
  const id = nanoid(21);
  await db.insert(players).values({
    id,
    gameId,
    name: trimmed,
    theme,
    card: generateCard(),
    // FREE も最初は未確定。光ったマスと同じように参加者がタップして確定する。
    marks: {} satisfies Marks,
  });
  return { playerId: id, state: await loadGameState(gameId) };
}

export async function getPlayer(gameId: string, playerId: string) {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(players)
    .where(and(eq(players.gameId, gameId), eq(players.id, playerId)))
    .limit(1);
  return rows[0] ?? null;
}

/** マスをタップ: マーク色を次の色へ循環させる。 */
export async function setPlayerMark(gameId: string, playerId: string, index: number, color?: string) {
  const player = await getPlayer(gameId, playerId);
  if (!player) throw new TRPCError({ code: "NOT_FOUND", message: "参加情報が見つかりません" });
  if (!Number.isInteger(index) || index < 0 || index > 24) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "マスが不正です" });
  }
  const current = sanitizeMarks(player.marks);
  const key = String(index);
  // すでに確定済みのマスは何度押しても変化させない（冪等）。
  if (current[key]) return { index, color: current[key], alreadyConfirmed: true };
  const next = color && isMarkColor(color) ? color : "red";
  const marks: Marks = { ...current, [key]: next };
  const db = await requireDb();
  await db
    .update(players)
    .set({ marks, lastSeenAt: new Date() })
    .where(and(eq(players.gameId, gameId), eq(players.id, playerId)));
  return { index, color: next, alreadyConfirmed: false };
}

export async function touchPlayer(gameId: string, playerId: string) {
  const player = await getPlayer(gameId, playerId);
  if (!player) throw new TRPCError({ code: "NOT_FOUND", message: "参加情報が見つかりません" });
  const db = await requireDb();
  await db
    .update(players)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(players.gameId, gameId), eq(players.id, playerId)));
  return { ok: true } as const;
}

/** 参加者が「参加しなおす」で退出したとき、そのカードを削除する。 */
export async function leaveGame(gameId: string, playerId: string) {
  const db = await requireDb();
  await db.delete(players).where(and(eq(players.gameId, gameId), eq(players.id, playerId)));
  return { ok: true } as const;
}

function computeState(
  game: { id: string; createdAt: Date },
  isHost: boolean,
  drawn: number[],
  rows: Player[]
): GameState {
  const drawnSet = new Set(drawn);
  const now = Date.now();

  const computed = rows.map(row => {
    const card = (Array.isArray(row.card) ? row.card : []) as CardCells;
    const lines = card.length === 25 ? findBingoLines(card, drawnSet) : [];
    const reachLines = card.length === 25 ? findReachLines(card, drawnSet) : [];
    return { row, lines, reachLines };
  });

  // ビンゴ順: ビンゴが成立する最後の抽選番号の順で並べる
  const orderKey = (card: CardCells, lines: number[][]) => {
    let last = -1;
    for (const line of lines) {
      for (const idx of line) {
        const n = card[idx];
        if (n === null) continue;
        const pos = drawn.indexOf(n);
        if (pos > last) last = pos;
      }
    }
    return last;
  };

  const bingoList = computed
    .filter(c => c.lines.length > 0)
    .map(c => ({ ...c, key: orderKey((Array.isArray(c.row.card) ? c.row.card : []) as CardCells, c.lines), at: c.row.createdAt }))
    .sort((a, b) => a.key - b.key || a.at.getTime() - b.at.getTime());

  const orderById = new Map(bingoList.map((c, i) => [c.row.id, i + 1]));

  return {
    gameId: game.id,
    createdAt: game.createdAt,
    isHost,
    drawnNumbers: drawn,
    remaining: MAX_NUMBER - drawn.length,
    players: computed.map(c => ({
      id: c.row.id,
      name: c.row.name,
      theme: c.row.theme,
      bingoLines: c.lines,
      reachLines: c.reachLines,
      isBingo: c.lines.length > 0,
      bingoOrder: orderById.get(c.row.id) ?? null,
      online: now - new Date(c.row.lastSeenAt).getTime() < ONLINE_WINDOW_MS,
    })),
    totalPlayers: rows.length,
    bingoWinners: bingoList.map((c, i) => ({ id: c.row.id, name: c.row.name, order: i + 1 })),
  };
}
