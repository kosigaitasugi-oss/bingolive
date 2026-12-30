/// <reference types="@cloudflare/workers-types" />

import {
  findBingoLines,
  findReachLines,
  generateCard,
  generateGameCode,
  isCardThemeId,
  isMarkColor,
  MAX_NUMBER,
  sanitizeMarks,
  shuffle,
  type CardCells,
  type Marks,
} from "../../../shared/bingo";

interface Env { DB: D1Database }
type Ctx = { request: Request; env: Env };
type Row = Record<string, unknown>;

const ONLINE_WINDOW_MS = 30_000;
const json = (value: unknown, status = 200, batch = false) => {
  const payload = { result: { data: { json: value } } };
  return Response.json(batch ? [payload] : payload, { status });
};
const fail = (message: string, code = "BAD_REQUEST", httpStatus = 400, batch = false) => {
  const payload = { error: { json: { message, code: -32000, data: { code, httpStatus } } } };
  return Response.json(batch ? [payload] : payload, { status: httpStatus });
};
const now = () => new Date().toISOString();
const randomId = (length: number) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(36)).join("").slice(0, length);
};
const token = () => randomId(40);
const parseJson = <T>(value: unknown, fallback: T): T => {
  try { return typeof value === "string" ? JSON.parse(value) as T : (value as T); } catch { return fallback; }
};
const inputOf = (request: Request, body: unknown): unknown => {
  if (request.method === "GET") {
    const raw = new URL(request.url).searchParams.get("input");
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed?.json ?? parsed?.["0"]?.json ?? parsed?.["0"] ?? parsed;
  }
  if (Array.isArray(body)) return body[0]?.json ?? body[0];
  return (body as { json?: unknown } | null)?.json ?? body;
};
const requiredString = (value: unknown, message: string) => {
  if (typeof value !== "string" || !value.trim()) throw new ApiError(message);
  return value.trim();
};
class ApiError extends Error { constructor(public message: string, public code = "BAD_REQUEST", public status = 400) { super(message); } }

async function game(env: Env, id: string) {
  return env.DB.prepare("SELECT * FROM games WHERE id = ?1 AND endedAt IS NULL LIMIT 1").bind(id).first<Row>();
}
async function host(env: Env, id: string, hostToken: string) {
  const row = await game(env, id);
  if (!row) throw new ApiError("ゲームが見つかりません", "NOT_FOUND", 404);
  if (!hostToken || row.hostToken !== hostToken) throw new ApiError("ホスト権限がありません", "FORBIDDEN", 403);
  return row;
}
async function player(env: Env, gameId: string, playerId: string) {
  const row = await env.DB.prepare("SELECT * FROM players WHERE gameId = ?1 AND id = ?2 LIMIT 1").bind(gameId, playerId).first<Row>();
  if (!row) throw new ApiError("参加情報が見つかりません", "NOT_FOUND", 404);
  return row;
}
async function state(env: Env, gameId: string, hostToken?: string) {
  const g = await game(env, gameId);
  if (!g) throw new ApiError("ゲームが見つかりません", "NOT_FOUND", 404);
  const [d, p] = await Promise.all([
    env.DB.prepare("SELECT number FROM draws WHERE gameId = ?1 ORDER BY id").bind(gameId).all<Row>(),
    env.DB.prepare("SELECT * FROM players WHERE gameId = ?1 ORDER BY createdAt").bind(gameId).all<Row>(),
  ]);
  const drawn = d.results.map((r: Row) => Number(r.number));
  // チャット（直近8秒）も一緒に返して、アクセス回数を減らす
  const cutoff = new Date(Date.now() - 8000).toISOString();
  const chats = await env.DB.prepare("SELECT id, name, text FROM chats WHERE gameId = ?1 AND createdAt >= ?2 ORDER BY id DESC LIMIT 30")
    .bind(gameId, cutoff > String(g.updatedAt) ? cutoff : g.updatedAt).all<Row>().catch(() => ({ results: [] as Row[] }));
  const drawnSet = new Set(drawn);
  const computed = p.results.map((row: Row) => {
    const card = parseJson<CardCells>(row.card, []);
    // 参加者が押して確定した番号だけを数える
    const marks = parseJson<Record<string, unknown>>(row.marks, {});
    const confirmed = new Set(card.filter((n, i): n is Exclude<typeof n, null> => n !== null && !!marks[String(i)] && drawnSet.has(n)));
    const lines = card.length === 25 ? findBingoLines(card, confirmed) : [];
    const reachLines = card.length === 25 ? findReachLines(card, confirmed) : [];
    return { row, card, lines, reachLines };
  });
  // 順位は、押してビンゴになった時刻が早い順（表がまだない場合は空）
  const w = await env.DB.prepare("SELECT playerId, at FROM wins WHERE gameId = ?1").bind(gameId).all<Row>().catch(() => ({ results: [] as Row[] }));
  const wonAt = new Map<string, string>(w.results.map((r: Row) => [String(r.playerId), String(r.at)]));
  const at = (c: { row: Row }) => wonAt.get(String(c.row.id)) ?? "9999";
  const winners = computed.filter(c => c.lines.length).sort((a, b) => at(a).localeCompare(at(b)));
  const orders = new Map(winners.map((c, i) => [String(c.row.id), i + 1]));
  return {
    chats: chats.results.reverse(), gameId, round: g.updatedAt, createdAt: g.createdAt, isHost: !!hostToken && hostToken === g.hostToken, drawnNumbers: drawn,
    remaining: MAX_NUMBER - drawn.length,
    players: computed.map(c => ({ id: c.row.id, name: c.row.name, theme: c.row.theme, bingoLines: c.lines, reachLines: c.reachLines, waiting: c.lines.length ? [] : [...new Set(c.reachLines.flatMap(line => line.map(i => c.card[i]).filter(n => n !== null && !drawnSet.has(n as number))))], isBingo: c.lines.length > 0, bingoOrder: orders.get(String(c.row.id)) ?? null, online: Date.now() - Date.parse(String(c.row.lastSeenAt)) < ONLINE_WINDOW_MS })),
    totalPlayers: p.results.length,
    bingoWinners: winners.map((c, i) => ({ id: c.row.id, name: c.row.name, order: i + 1 })),
  };
}
async function system(env: Env, gameId: string, text: string) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS chats (id INTEGER PRIMARY KEY AUTOINCREMENT, gameId TEXT, name TEXT, text TEXT, createdAt TEXT)").run();
  await env.DB.prepare("INSERT INTO chats (gameId, name, text, createdAt) VALUES (?1, 'システム', ?2, ?3)").bind(gameId, text, now()).run();
}
/** このマスの確定で新しくリーチ・ビンゴになったら、チャットにシステム発言を出す */
async function announce(env: Env, gameId: string, playerId: string, name: string, card: CardCells, marks: Marks, key: string) {
  if (card.length !== 25) return;
  const d = await env.DB.prepare("SELECT number FROM draws WHERE gameId = ?1").bind(gameId).all<Row>();
  const drawn = new Set(d.results.map((r: Row) => Number(r.number)));
  const check = (skip?: string) => {
    const confirmed = new Set(card.filter((n, i): n is Exclude<typeof n, null> => n !== null && String(i) !== skip && !!(marks as Record<string, unknown>)[String(i)] && drawn.has(n)));
    return { bingo: findBingoLines(card, confirmed).length, reach: findReachLines(card, confirmed).length };
  };
  const before = check(key), after = check();
  const text = !before.bingo && after.bingo ? `${name}さん ビンゴ！` : !after.bingo && !before.reach && after.reach ? `${name}さん リーチ！` : null;
  if (!before.bingo && after.bingo) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS wins (playerId TEXT PRIMARY KEY, gameId TEXT, at TEXT)").run();
    await env.DB.prepare("INSERT OR IGNORE INTO wins (playerId, gameId, at) VALUES (?1, ?2, ?3)").bind(playerId, gameId, now()).run();
  }
  if (text) await system(env, gameId, text);
}
async function dispatch(proc: string, input: any, env: Env): Promise<unknown> {
  // create は入力なしで呼ばれるため、ゲームコードの検証は各既存ゲーム手続きで行う。
  const id = typeof input?.gameId === "string" ? input.gameId.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  const requireGameId = () => { if (!id || id.length < 4) throw new ApiError("ゲームコードが不正です"); return id; };
  switch (proc) {
    case "create": {
      for (let i = 0; i < 8; i++) {
        const gameId = generateGameCode(6, () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
        const hostToken = token();
        try { await env.DB.prepare("INSERT INTO games (id, hostToken, previousId, createdAt, updatedAt) VALUES (?1, ?2, NULL, ?3, ?3)").bind(gameId, hostToken, now()).run(); return { gameId, hostToken }; } catch (e) { if (i === 7) throw e; }
      }
      throw new ApiError("ゲームを作成できませんでした", "INTERNAL_SERVER_ERROR", 500);
    }
    case "state": return state(env, requireGameId(), input?.hostToken);
    case "draw": {
      const gameId = requireGameId(); const h = requiredString(input?.hostToken, "ホスト権限がありません");
      const n = Number(input?.number);
      if (Number.isInteger(n) && n >= 1 && n <= MAX_NUMBER) {
        // 権限確認・重複確認・保存を1回の問い合わせで行う
        const saved = await env.DB.prepare("INSERT INTO draws (gameId, number, createdAt) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM games WHERE id = ?1 AND hostToken = ?4 AND endedAt IS NULL) AND NOT EXISTS (SELECT 1 FROM draws WHERE gameId = ?1 AND number = ?2)").bind(gameId, n, now(), h).run();
        if (saved.meta.changes) return n;
        await host(env, gameId, h);
        throw new ApiError("その番号はすでに抽選済みです", "CONFLICT", 409);
      }
      await host(env, gameId, h);
      const rows = await env.DB.prepare("SELECT number FROM draws WHERE gameId = ?1").bind(gameId).all<Row>();
      const used = new Set<number>(rows.results.map((r: Row) => Number(r.number))); const rest = Array.from({ length: MAX_NUMBER }, (_, i) => i + 1).filter(n => !used.has(n));
      if (!rest.length) return null;
      // ホスト画面で確定した番号をそのまま保存する
      const requested = input?.number === undefined ? undefined : Number(input.number);
      if (requested !== undefined && !rest.includes(requested)) throw new ApiError("その番号はすでに抽選済みです", "CONFLICT", 409);
      const picked = requested ?? shuffle(rest)[0];
      try { await env.DB.prepare("INSERT INTO draws (gameId, number, createdAt) VALUES (?1, ?2, ?3)").bind(gameId, picked, now()).run(); } catch { throw new ApiError("抽選が重複しました。もう一度お試しください", "CONFLICT", 409); }
      return picked;
    }
    case "reset": {
      const gameId = requireGameId(); const h = requiredString(input?.hostToken, "ホスト権限がありません"); await host(env, gameId, h);
      const timestamp = now();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS wins (playerId TEXT PRIMARY KEY, gameId TEXT, at TEXT)").run();
      await env.DB.prepare("DELETE FROM wins WHERE gameId = ?1").bind(gameId).run();
      // 参加者は残し、抽選履歴を消して全員のカードを配り直す。
      const members = await env.DB.prepare("SELECT id FROM players WHERE gameId = ?1").bind(gameId).all<Row>();
      await env.DB.batch([
        env.DB.prepare("DELETE FROM draws WHERE gameId = ?1").bind(gameId),
        ...members.results.map((m: Row) => env.DB.prepare("UPDATE players SET card = ?1, marks = '{}', updatedAt = ?2 WHERE id = ?3").bind(JSON.stringify(generateCard()), timestamp, m.id)),
        env.DB.prepare("UPDATE games SET endedAt = NULL, updatedAt = ?1 WHERE id = ?2").bind(timestamp, gameId),
      ]);
      return { gameId, hostToken: h };
    }
    case "join": {
      const name = requiredString(input?.name, "名前を入力してください"); const theme = requiredString(input?.theme, "カードデザインが不正です");
      const gameId = requireGameId(); if (name.length > 30) throw new ApiError("名前は30文字までです"); if (!isCardThemeId(theme)) throw new ApiError("カードデザインが不正です"); await game(env, gameId) || (() => { throw new ApiError("ゲームが見つかりません", "NOT_FOUND", 404); })();
      const playerId = randomId(21), created = now(); await env.DB.prepare("INSERT INTO players (id, gameId, name, theme, card, marks, lastSeenAt, createdAt, updatedAt) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?7)").bind(playerId, gameId, name, theme, JSON.stringify(generateCard()), "{}", created).run(); await system(env, gameId, `${name}さんが入室しました`); return { playerId, state: await state(env, gameId) };
    }
    case "me": { const p = await player(env, id, requiredString(input?.playerId, "参加情報が見つかりません")); return { id: p.id, name: p.name, theme: p.theme, card: parseJson(p.card, []), marks: parseJson(p.marks, {}) }; }
    case "setMark": {
      const p = await player(env, id, requiredString(input?.playerId, "参加情報が見つかりません")); const index = Number(input?.index); if (!Number.isInteger(index) || index < 0 || index > 24) throw new ApiError("マスが不正です");
      const marks = sanitizeMarks(parseJson(p.marks, {})); const key = String(index); if (marks[key]) return { index, color: marks[key], alreadyConfirmed: true }; const color = isMarkColor(input?.color) ? input.color : "red"; marks[key] = color; await env.DB.prepare("UPDATE players SET marks = ?1, lastSeenAt = ?2, updatedAt = ?2 WHERE gameId = ?3 AND id = ?4").bind(JSON.stringify(marks), now(), id, p.id).run(); await announce(env, id, String(p.id), String(p.name), parseJson<CardCells>(p.card, []), marks, key); return { index, color, alreadyConfirmed: false };
    }
    case "touch": { await player(env, id, requiredString(input?.playerId, "参加情報が見つかりません")); await env.DB.prepare("UPDATE players SET lastSeenAt = ?1 WHERE gameId = ?2 AND id = ?3").bind(now(), id, input.playerId).run(); return { ok: true }; }
    case "leave": { await env.DB.prepare("DELETE FROM players WHERE gameId = ?1 AND id = ?2").bind(id, requiredString(input?.playerId, "参加情報が見つかりません")).run(); return { ok: true }; }
    default: throw new ApiError("手続きが見つかりません", "NOT_FOUND", 404);
  }
}

export const onRequest = async ({ request, env }: Ctx) => {
  const batch = new URL(request.url).searchParams.get("batch") === "1";
  if (request.method !== "GET" && request.method !== "POST") return fail("GET または POST のみ対応しています", "METHOD_NOT_SUPPORTED", 405, batch);
  const route = new URL(request.url).pathname.split("/api/trpc/")[1]?.replace(/\/$/, "") ?? "";
  const proc = route.startsWith("bingo.") ? route.slice("bingo.".length) : route;
  let body: unknown;
  try { if (request.method === "POST") body = await request.json(); } catch { return fail("リクエストJSONを解析できません。POST body は {json: {...}} 形式で送信してください", "BAD_REQUEST", 400, batch); }
  const isBatch = Array.isArray(body) || batch;
  try { return json(await dispatch(proc, inputOf(request, body), env), 200, isBatch); }
  catch (e) { if (e instanceof SyntaxError) return fail("input JSONを解析できません", "BAD_REQUEST", 400, isBatch); if (e instanceof ApiError) return fail(e.message, e.code, e.status, isBatch); console.error(e); return fail("サーバー内部エラー", "INTERNAL_SERVER_ERROR", 500, isBatch); }
};
