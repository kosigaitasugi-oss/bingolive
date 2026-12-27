/**
 * ビンゴの共通ロジック。サーバーとクライアントの両方から使う。
 * カードは 25 マス（0..24）、中央 (index 12) は FREE。
 */

export const BOARD_SIZE = 5;
export const MAX_NUMBER = 75;
export const COLUMN_LETTERS = ["B", "I", "N", "G", "O"] as const;
export const FREE_INDEX = 12;

export type ColumnLetter = (typeof COLUMN_LETTERS)[number];

/** カードのマス番号。index 12 は null (FREE)。 */
export type CardCells = (number | null)[];

/** 抽選番号 → B/I/N/G/O */
export function columnOf(n: number): ColumnLetter {
  return COLUMN_LETTERS[Math.min(4, Math.floor((n - 1) / 15))];
}

export function formatNumber(n: number): string {
  return `${columnOf(n)}-${n}`;
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 各列（B:1-15 … O:61-75）から 5 個ずつ取り、中央を FREE にした 5x5 カードを作る。 */
export function generateCard(rng: () => number = Math.random): CardCells {
  const cells: CardCells = [];
  for (let col = 0; col < BOARD_SIZE; col++) {
    const pool = Array.from({ length: 15 }, (_, i) => col * 15 + i + 1);
    const picked = shuffle(pool, rng).slice(0, BOARD_SIZE);
    for (let row = 0; row < BOARD_SIZE; row++) {
      cells[row * BOARD_SIZE + col] = picked[row];
    }
  }
  cells[FREE_INDEX] = null;
  return cells;
}

export function isValidCard(card: unknown): card is CardCells {
  if (!Array.isArray(card) || card.length !== 25) return false;
  const seen = new Set<number>();
  for (let i = 0; i < 25; i++) {
    const v = card[i];
    if (i === FREE_INDEX) {
      if (v !== null) return false;
      continue;
    }
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > MAX_NUMBER) return false;
    if (columnOf(v) !== COLUMN_LETTERS[i % BOARD_SIZE]) return false;
    if (seen.has(v)) return false;
    seen.add(v);
  }
  return true;
}

/** 揃っているビンゴライン（マスの index 配列）を返す。行・列・斜め。 */
export function findBingoLines(card: CardCells, drawn: ReadonlySet<number>): number[][] {
  const lines: number[][] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    lines.push(Array.from({ length: BOARD_SIZE }, (_, j) => i * BOARD_SIZE + j)); // 行
    lines.push(Array.from({ length: BOARD_SIZE }, (_, j) => j * BOARD_SIZE + i)); // 列
  }
  lines.push([0, 6, 12, 18, 24]); // 斜め ↘
  lines.push([4, 8, 12, 16, 20]); // 斜め ↙

  const isHit = (idx: number) => {
    if (idx === FREE_INDEX) return true;
    const n = card[idx];
    return n !== null && drawn.has(n);
  };

  return lines.filter(line => line.every(isHit));
}

/** 1マスだけ未確定のライン（リーチ）を返す。ビンゴ成立ラインは除外する。 */
export function findReachLines(card: CardCells, drawn: ReadonlySet<number>): number[][] {
  const lines: number[][] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    lines.push(Array.from({ length: BOARD_SIZE }, (_, j) => i * BOARD_SIZE + j));
    lines.push(Array.from({ length: BOARD_SIZE }, (_, j) => j * BOARD_SIZE + i));
  }
  lines.push([0, 6, 12, 18, 24]);
  lines.push([4, 8, 12, 16, 20]);
  const isHit = (idx: number) => {
    if (idx === FREE_INDEX) return true;
    const n = card[idx];
    return n !== null && drawn.has(n);
  };
  return lines.filter(line => line.filter(isHit).length === BOARD_SIZE - 1);
}

export function isBingo(card: CardCells, drawn: ReadonlySet<number>): boolean {
  return findBingoLines(card, drawn).length > 0;
}

/** 6 文字のゲームコード (紛らわしい文字を除く) */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateGameCode(length = 6, rng: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeGameCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** マークの色。タップのたびに次の色へ循環する。 */
export const MARK_COLORS = [
  { id: "red", label: "レッド" },
  { id: "amber", label: "アンバー" },
  { id: "lime", label: "ライム" },
  { id: "sky", label: "スカイ" },
  { id: "violet", label: "バイオレット" },
] as const;

export type MarkColorId = (typeof MARK_COLORS)[number]["id"];

export function nextMarkColor(current: string | undefined): MarkColorId {
  const idx = MARK_COLORS.findIndex(c => c.id === current);
  return MARK_COLORS[(idx + 1) % MARK_COLORS.length].id;
}

export function isMarkColor(value: unknown): value is MarkColorId {
  return MARK_COLORS.some(c => c.id === value);
}

/** プレイヤーごとのマーク色 { マスindex: 色id } */
export type Marks = Record<string, MarkColorId>;

export function sanitizeMarks(input: unknown): Marks {
  const out: Marks = {};
  if (!input || typeof input !== "object") return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || idx < 0 || idx > 24) continue;
    if (!isMarkColor(v)) continue;
    out[String(idx)] = v;
  }
  return out;
}

/** カードデザイン（テーマ）。Tailwind のクラス名ではなく CSS 変数で表現する。 */
export type CardTheme = {
  id: string;
  name: string;
  description: string;
  /** カード全体 */
  bg: string;
  border: string;
  /** 見出し・文字 */
  ink: string;
  subtle: string;
  /** 数字マスの通常状態 */
  cellBg: string;
  cellBorder: string;
  /** 見出しバーの色 */
  headerBg: string;
  headerInk: string;
  /** 抽選済み（光る）マスの発光色 */
  glow: string;
  /** カード上の演出用フォント */
  font: string;
};

export const CARD_THEMES: CardTheme[] = [
  {
    id: "sakura",
    name: "さくら",
    description: "やわらかいピンクと花びら",
    bg: "#fff1f5",
    border: "#f9c6d4",
    ink: "#7a2340",
    subtle: "#c25a7c",
    cellBg: "#ffffff",
    cellBorder: "#f6c9d6",
    headerBg: "#e8567f",
    headerInk: "#ffffff",
    glow: "#ff3d7f",
    font: "var(--font-round)",
  },
  {
    id: "navy",
    name: "クラシック",
    description: "本格派の紺とゴールド",
    bg: "#0f1b33",
    border: "#2b3d63",
    ink: "#f6e7c1",
    subtle: "#9fb1d6",
    cellBg: "#182846",
    cellBorder: "#2e4370",
    headerBg: "#c9a24b",
    headerInk: "#1a1a1a",
    glow: "#ffd166",
    font: "var(--font-display)",
  },
  {
    id: "retro",
    name: "レトロ",
    description: "昭和のポスター風クリーム×赤",
    bg: "#f6ecd6",
    border: "#d8c49a",
    ink: "#5a2a1d",
    subtle: "#8a5a3c",
    cellBg: "#fffaf0",
    cellBorder: "#e4d3ad",
    headerBg: "#c8402e",
    headerInk: "#fff6e6",
    glow: "#ff8a3d",
    font: "var(--font-serif-jp)",
  },
  {
    id: "neon",
    name: "ネオン",
    description: "夜の街のシアンとマゼンタ",
    bg: "#0a0a14",
    border: "#2a2a4a",
    ink: "#e6f9ff",
    subtle: "#8ea3c7",
    cellBg: "#141428",
    cellBorder: "#2c2c52",
    headerBg: "#00e5ff",
    headerInk: "#001018",
    glow: "#00f0ff",
    font: "var(--font-display)",
  },
  {
    id: "mint",
    name: "ミント",
    description: "涼しげな水色とグリーン",
    bg: "#eafaf3",
    border: "#bfe9d8",
    ink: "#12463a",
    subtle: "#3f8a74",
    cellBg: "#ffffff",
    cellBorder: "#c9ecdf",
    headerBg: "#1fb58a",
    headerInk: "#ffffff",
    glow: "#14d39a",
    font: "var(--font-round)",
  },
  {
    id: "sunset",
    name: "サンセット",
    description: "夕焼けのオレンジとパープル",
    bg: "#2a1438",
    border: "#4c2a5e",
    ink: "#ffe9d6",
    subtle: "#d0a8c9",
    cellBg: "#3a1d4c",
    cellBorder: "#5a3370",
    headerBg: "#ff7a45",
    headerInk: "#2a1438",
    glow: "#ffb347",
    font: "var(--font-display)",
  },
];

export function getCardTheme(id: string | undefined | null): CardTheme {
  return CARD_THEMES.find(t => t.id === id) ?? CARD_THEMES[0];
}

export function isCardThemeId(id: unknown): id is string {
  return typeof id === "string" && CARD_THEMES.some(t => t.id === id);
}
