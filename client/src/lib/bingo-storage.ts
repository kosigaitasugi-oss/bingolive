/** ホストトークン・参加者 ID をブラウザに保存する。 */

const hostKey = (gameId: string) => `bingolive:host:${gameId}`;
const playerKey = (gameId: string) => `bingolive:player:${gameId}`;
const LAST_PLAYER_KEY = "bingolive:lastPlayer";

export type LastPlayer = { gameId: string; playerId: string };

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // localStorage unavailable
  }
}

function safeRemove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getHostToken(gameId: string): string | null {
  return safeGet(hostKey(gameId));
}

export function saveHostToken(gameId: string, token: string) {
  safeSet(hostKey(gameId), token);
}

export function getPlayerId(gameId: string): string | null {
  return safeGet(playerKey(gameId));
}

export function savePlayerId(gameId: string, playerId: string) {
  safeSet(playerKey(gameId), playerId);
  safeSet(LAST_PLAYER_KEY, JSON.stringify({ gameId, playerId }));
}

export function forgetPlayer(gameId: string) {
  safeRemove(playerKey(gameId));
  safeRemove(LAST_PLAYER_KEY);
}

export function getLastPlayer(): LastPlayer | null {
  const raw = safeGet(LAST_PLAYER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LastPlayer;
    if (typeof parsed?.gameId === "string" && typeof parsed?.playerId === "string") return parsed;
  } catch {
    // ignore
  }
  return null;
}

/** 抽選番号の列ごとの色 */
export const COLUMN_COLORS = {
  B: "#4fa3ff",
  I: "#ff4d4d",
  N: "#e9edf5",
  G: "#33d17a",
  O: "#ffa033",
} as const;

export const MARK_HEX: Record<string, string> = {
  red: "#ef4444",
  amber: "#f59e0b",
  lime: "#84cc16",
  sky: "#0ea5e9",
  violet: "#8b5cf6",
};

function hexToRgba(hex: string, alpha: number) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export { hexToRgba };
