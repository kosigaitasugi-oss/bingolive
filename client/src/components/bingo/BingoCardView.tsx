import { MARK_HEX, hexToRgba } from "@/lib/bingo-storage";
import { cn } from "@/lib/utils";
import { BOARD_SIZE, COLUMN_LETTERS, FREE_INDEX, type CardCells, type CardTheme, type Marks } from "@shared/bingo";
import { useEffect, useRef, useState } from "react";

type BingoCardViewProps = {
  card: CardCells;
  theme: CardTheme;
  drawn: ReadonlySet<number>;
  marks: Marks;
  bingoLines: number[][];
  /** ヒットしたマスをタップしたとき */
  onCellTap?: (index: number) => void;
  className?: string;
};

export function isCellHit(card: CardCells, drawn: ReadonlySet<number>, index: number) {
  if (index === FREE_INDEX) return true;
  const n = card[index];
  return n !== null && n !== undefined && drawn.has(n);
}

export function BingoCardView({ card, theme, drawn, marks, bingoLines, onCellTap, className }: BingoCardViewProps) {
  const prevDrawn = useRef<ReadonlySet<number>>(drawn);
  const [justHit, setJustHit] = useState<Set<number>>(new Set());

  // 新しくヒットしたマスを検出して弾ませる
  useEffect(() => {
    const prev = prevDrawn.current;
    if (prev === drawn) return;
    const newly = new Set<number>();
    card.forEach((n, i) => {
      if (i !== FREE_INDEX && n !== null && drawn.has(n) && !prev.has(n)) newly.add(i);
    });
    prevDrawn.current = drawn;
    if (newly.size === 0) return;
    setJustHit(newly);
    const t = setTimeout(() => setJustHit(new Set()), 1000);
    return () => clearTimeout(t);
  }, [drawn, card]);

  const bingoCells = new Set(bingoLines.flat());

  return (
    <div
      className={cn("relative select-none rounded-[28px] p-3 shadow-2xl sm:p-4", className)}
      style={{ background: theme.bg, border: `2px solid ${theme.border}` }}
    >
      <div
        className="font-round mb-3 flex items-center justify-center gap-3 rounded-2xl py-2 text-lg font-black tracking-[0.35em]"
        style={{ background: theme.headerBg, color: theme.headerInk }}
      >
        BINGO
      </div>
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {COLUMN_LETTERS.map(letter => (
          <div key={letter} className="pb-0.5 text-center text-[11px] font-bold tracking-widest" style={{ color: theme.subtle }}>
            {letter}
          </div>
        ))}
        {Array.from({ length: BOARD_SIZE * BOARD_SIZE }, (_, index) => {
          const n = card[index];
          const isFree = index === FREE_INDEX;
          const hit = isCellHit(card, drawn, index);
          const mark = hit ? marks[String(index)] : undefined;
          const fill = isFree ? (mark ? MARK_HEX[mark] : theme.headerBg) : hit ? (mark ? MARK_HEX[mark] : theme.glow) : undefined;
          const glowSource = fill ?? theme.glow;
          const inBingo = bingoCells.has(index);

          return (
            <button
              key={index}
              type="button"
              disabled={!hit || !onCellTap || !!mark}
              onClick={() => hit && !mark && onCellTap?.(index)}
              aria-label={isFree ? `FREE 中央マス${mark ? " 確定済み" : " タップで確定"}` : `${n ?? ""} ${hit ? mark ? "確定済み" : "抽選済み タップで確定" : "未抽選"}`}
              className={cn(
                "relative flex aspect-square items-center justify-center rounded-xl font-bold transition-colors duration-300",
                hit && onCellTap && !mark && "active:scale-95",
                justHit.has(index) && "cell-just-hit",
                hit && !mark && !justHit.has(index) && "cell-glow",
                inBingo && "ring-[3px] ring-offset-2"
              )}
              style={
                {
                  background: hit ? fill : theme.cellBg,
                  border: hit ? `2px solid ${fill}` : `2px solid ${theme.cellBorder}`,
                  color: hit ? (isLight(fill ?? "#000") ? "#111" : "#fff") : theme.ink,
                  "--glow-soft": hexToRgba(glowSource, 0.6),
                  ...(inBingo ? { "--tw-ring-color": theme.headerBg } : {}),
                } as React.CSSProperties
              }
            >
              {isFree ? (
                <span className="font-display text-[10px] leading-none tracking-wider sm:text-sm">FREE</span>
              ) : (
                <span className="font-display text-lg leading-none sm:text-2xl">{n}</span>
              )}
              {mark && !isFree && hit && (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-white/80" />
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-[11px]" style={{ color: theme.subtle }}>
        光っているマスを1回タップすると確定します
      </p>
    </div>
  );
}

/** 背景色が明るいか（文字色を決めるため） */
function isLight(hex: string) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150;
}
