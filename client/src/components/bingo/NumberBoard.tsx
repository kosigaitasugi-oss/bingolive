import { COLUMN_COLORS, hexToRgba } from "@/lib/bingo-storage";
import { cn } from "@/lib/utils";
import { COLUMN_LETTERS } from "@shared/bingo";
import { memo } from "react";

type NumberBoardProps = {
  drawn: ReadonlySet<number>;
  latest?: number | null;
  className?: string;
};

function NumberBoardImpl({ drawn, latest, className }: NumberBoardProps) {
  return (
    <div className={cn("select-none", className)}>
      <div className="grid grid-cols-15 gap-1 sm:gap-1.5">
        {COLUMN_LETTERS.map(letter => (
          <div
            key={letter}
            className="font-display rounded-md py-1 text-center text-xs sm:text-base"
            style={{ background: COLUMN_COLORS[letter], color: letter === "N" ? "#0b1020" : "#0b1020" }}
          >
            {letter}
          </div>
        ))}
        {Array.from({ length: 75 }, (_, i) => {
          const n = i + 1;
          const letter = COLUMN_LETTERS[Math.floor(i / 15)];
          const isDrawn = drawn.has(n);
          const isLatest = latest === n;
          return (
            <div
              key={n}
              className={cn(
                "font-display flex aspect-square items-center justify-center rounded-md text-[10px] leading-none transition-all duration-300 sm:rounded-lg sm:text-lg",
                isDrawn ? "text-stage" : "bg-white/[0.04] text-white/25",
                isLatest && "pop-in z-10 scale-110 outline-2 outline-magenta sm:outline-4"
              )}
              style={
                isDrawn
                  ? {
                      background: COLUMN_COLORS[letter],
                      boxShadow: isLatest ? `0 0 24px 6px ${hexToRgba(COLUMN_COLORS[letter], 0.8)}` : undefined,
                    }
                  : undefined
              }
            >
              {n}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const NumberBoard = memo(NumberBoardImpl);
