import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";

type Props = {
  players: { id: string; name: string; reachLines: number[][]; isBingo: boolean }[];
  /** 自分自身は除く（参加者画面には専用の表示があるため） */
  selfId?: string;
  hidden?: boolean;
  className?: string;
  /** 左端まで流れきる秒数 */
  seconds?: number;
  /** 誰かが新しくリーチになったとき */
  onReach?: (names: string[]) => void;
};

/** 新しくリーチになった人の名前を画面に流す */
export function ReachBroadcast({ players, selfId, hidden, className = "top-1/3", onReach, seconds = 7 }: Props) {
  const known = useRef<Set<string> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const reached = players.filter(p => p.reachLines.length > 0);
    // 画面を開いた時点ですでにリーチの人は流さない
    if (known.current === null) {
      known.current = new Set(reached.map(p => p.id));
      return;
    }
    const fresh = reached.filter(p => !known.current!.has(p.id));
    // 新規ゲーム後にもう一度流せるよう、いまリーチの人だけを覚える
    known.current = new Set(reached.map(p => p.id));
    const names = fresh.filter(p => p.id !== selfId && !p.isBingo).map(p => `${p.name} さん`);
    if (names.length === 0) return;
    setMessage(`${names.join("・")} リーチ！`);
    onReach?.(names);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), seconds * 1000 + 200);
  }, [players, selfId]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  if (!message || hidden) return null;
  return (
    <div className={cn("reach-notice pointer-events-none fixed inset-x-0 z-40 overflow-hidden", className)}>
      <div key={message} style={{ animationDuration: `${seconds}s` }} className="reach-track font-round text-center text-5xl font-black text-amber-300 drop-shadow-[0_4px_18px_rgba(0,0,0,0.7)] sm:text-7xl">
        {message}
      </div>
    </div>
  );
}
