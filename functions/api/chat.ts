/// <reference types="@cloudflare/workers-types" />
type Ctx = { request: Request; env: { DB: D1Database } };

export const onRequest = async ({ request, env }: Ctx) => {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS chats (id INTEGER PRIMARY KEY AUTOINCREMENT, gameId TEXT, name TEXT, text TEXT, createdAt TEXT)").run();
  const body: any = request.method === "POST" ? await request.json().catch(() => ({})) : {};
  const gameId = String(body.gameId ?? new URL(request.url).searchParams.get("gameId") ?? "").toUpperCase();
  const game = await env.DB.prepare("SELECT * FROM games WHERE id = ?1 AND endedAt IS NULL").bind(gameId).first<any>();
  if (!game) return new Response("not found", { status: 404 });

  if (request.method === "POST") {
    const text = String(body.text ?? "").trim().slice(0, 100);
    let name: string | null = body.hostToken && body.hostToken === game.hostToken ? "ホスト" : null;
    if (!name) {
      const p = await env.DB.prepare("SELECT name FROM players WHERE gameId = ?1 AND id = ?2").bind(gameId, String(body.playerId ?? "")).first<any>();
      name = p?.name ?? null;
    }
    if (!name || !text) return new Response("bad request", { status: 400 });
    // 8秒より古い発言は、送信のたびに削除する
    await env.DB.prepare("DELETE FROM chats WHERE createdAt < ?1").bind(new Date(Date.now() - 8000).toISOString()).run();
    await env.DB.prepare("INSERT INTO chats (gameId, name, text, createdAt) VALUES (?1, ?2, ?3, ?4)").bind(gameId, name, text, new Date().toISOString()).run();
    return Response.json({ ok: true });
  }
  return new Response("method not allowed", { status: 405 });
};
