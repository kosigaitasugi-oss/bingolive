import { describe, expect, it } from "vitest";
import {
  COLUMN_LETTERS,
  columnOf,
  findBingoLines,
  generateCard,
  generateGameCode,
  isBingo,
  isValidCard,
  nextMarkColor,
  normalizeGameCode,
  sanitizeMarks,
} from "./bingo";

describe("generateCard", () => {
  it("各列に 1-15, 16-30 … の範囲から 5 個ずつ入り、中央が FREE", () => {
    const card = generateCard();
    expect(isValidCard(card)).toBe(true);
    expect(card[12]).toBeNull();
    for (let col = 0; col < 5; col++) {
      const values = Array.from({ length: 5 }, (_, row) => card[row * 5 + col]);
      const numbers = values.filter((v): v is number => v !== null);
      // N 列の中央のみ FREE
      expect(numbers).toHaveLength(col === 2 ? 4 : 5);
      for (const v of numbers) expect(columnOf(v)).toBe(COLUMN_LETTERS[col]);
      expect(new Set(numbers).size).toBe(numbers.length);
    }
  });

  it("カードは生成ごとに異なる", () => {
    const a = generateCard().join(",");
    const b = generateCard().join(",");
    expect(a).not.toBe(b);
  });
});

describe("findBingoLines", () => {
  const card = generateCard(() => 0.5);
  const firstRow = card.slice(0, 5).filter((n): n is number => n !== null);
  const firstColumn = Array.from({ length: 5 }, (_, r) => card[r * 5]).filter((n): n is number => n !== null);

  it("1 行揃うとビンゴ", () => {
    const lines = findBingoLines(card, new Set(firstRow));
    expect(lines).toContainEqual([0, 1, 2, 3, 4]);
    expect(isBingo(card, new Set(firstRow))).toBe(true);
  });

  it("1 列揃うとビンゴ", () => {
    const lines = findBingoLines(card, new Set(firstColumn));
    expect(lines).toContainEqual([0, 5, 10, 15, 20]);
  });

  it("斜めは FREE を含めて揃えばビンゴ", () => {
    const down = [0, 6, 18, 24].map(i => card[i] as number);
    expect(findBingoLines(card, new Set(down))).toContainEqual([0, 6, 12, 18, 24]);

    const up = [4, 8, 16, 20].map(i => card[i] as number);
    expect(findBingoLines(card, new Set(up))).toContainEqual([4, 8, 12, 16, 20]);
  });

  it("そろっていなければビンゴでない", () => {
    expect(findBingoLines(card, new Set(firstRow.slice(0, 4)))).toEqual([]);
    expect(isBingo(card, new Set())).toBe(false);
  });
});

describe("ゲームコード", () => {
  it("生成コードは英数字 6 文字で、正規化できる", () => {
    const code = generateGameCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(normalizeGameCode(` ${code.toLowerCase()} `)).toBe(code);
  });
});

describe("マーク色", () => {
  it("タップで 5 色を循環する", () => {
    let c: string | undefined;
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      c = nextMarkColor(c);
      seen.push(c);
    }
    expect(new Set(seen).size).toBe(5);
    expect(nextMarkColor(c)).toBe("red");
  });

  it("不正な値は捨てる", () => {
    expect(sanitizeMarks({ 0: "red", 25: "red", x: "red", 3: "nope" })).toEqual({ 0: "red" });
  });
});
