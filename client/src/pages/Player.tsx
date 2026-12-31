import { BingoCardView } from "@/components/bingo/BingoCardView";
import { Brand } from "@/components/bingo/Brand";
import { ReachBroadcast } from "@/components/bingo/ReachBroadcast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { COLUMN_COLORS, forgetPlayer, getPlayerId, savePlayerId } from "@/lib/bingo-storage";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  CARD_THEMES,
  columnOf,
  findBingoLines,
  findReachLines,
  normalizeGameCode,
  type CardCells,
  type CardTheme,
  type Marks,
} from "@shared/bingo";
import { Chat } from "@/components/bingo/Chat";
import "@/components/bingo/card.css";
import { sendSignal, useSignal } from "@/lib/signal";
import confetti from "canvas-confetti";
import { Check, Loader2, PartyPopper, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Link, useParams } from "wouter";

/** 合図が使えないときの確認間隔 */
const POLL_MS = 1500;
/** 合図が使えるときの予備の確認間隔 */
const BACKUP_MS = 10_000;
const TOUCH_MS = 25_000;

export default function Player() {
  const params = useParams<{ gameId: string }>();
  const gameId = normalizeGameCode(params.gameId ?? "");
  const [playerId, setPlayerId] = useState<string | null>(() => getPlayerId(gameId));
  const [unavailable, setUnavailable] = useState(false);

  if (unavailable) {
    return (
      <GameUnavailable
        gameId={gameId}
        onRetry={() => {
          setUnavailable(false);
        }}
      />
    );
  }

  if (playerId) {
    return (
      <PlayerGame
        key={playerId}
        gameId={gameId}
        playerId={playerId}
        onInvalid={() => {
          forgetPlayer(gameId);
          setPlayerId(null);
        }}
        onUnavailable={() => {
          forgetPlayer(gameId);
          setPlayerId(null);
          setUnavailable(true);
        }}
      />
    );
  }
  return (
    <JoinForm
      gameId={gameId}
      onJoined={id => {
        savePlayerId(gameId, id);
        sendSignal(gameId);
        setPlayerId(id);
      }}
      onUnavailable={() => setUnavailable(true)}
    />
  );
}

function isNotFound(err: unknown) {
  return (err as { data?: { code?: string } } | null)?.data?.code === "NOT_FOUND";
}

function GameUnavailable({ gameId, onRetry }: { gameId: string; onRetry: () => void }) {
  return (
    <Shell>
      <Brand size="md" className="justify-center" />
      <p className="font-round mt-8 text-xl font-black">このゲームは終了しています</p>
      <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/60">
        コード「{gameId}」のゲームは存在しないか、主催者が新しいゲームを開始しました。
        会場の画面に表示されている新しいコードを読み取って、参加しなおしてください。
      </p>
      <div className="mt-6 flex gap-3">
        <Button className="font-round" onClick={onRetry}>
          もう一度確認する
        </Button>
        <Button asChild variant="outline" className="font-round border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white">
          <Link href="/">ホームへ</Link>
        </Button>
      </div>
    </Shell>
  );
}

/* ---------------- 参加フォーム ---------------- */

function JoinForm({
  gameId,
  onJoined,
  onUnavailable,
}: {
  gameId: string;
  onJoined: (playerId: string) => void;
  onUnavailable: () => void;
}) {
  const [name, setName] = useState("");
  const [themeId, setThemeId] = useState<string>(CARD_THEMES[0].id);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [joining, setJoining] = useState(false);
  const [notice, setNotice] = useState(false);
  const [autoJoin, setAutoJoin] = useState(() => localStorage.getItem("bingo-auto") === "1");

  const stateQ = trpc.bingo.state.useQuery(
    { gameId },
    { refetchInterval: 5000, retry: (count, err) => (isNotFound(err) ? false : count < 3) }
  );

  const join = trpc.bingo.join.useMutation({
    onSuccess: ({ playerId }) => {
      toast.success("参加しました！抽選が始まるまで待ってね");
      onJoined(playerId);
    },
    onError: error => toast.error(error.message || "参加できませんでした"),
  });

  if (stateQ.isLoading) {
    return (
      <Shell>
        <Loader2 className="h-8 w-8 animate-spin text-magenta" />
      </Shell>
    );
  }

  if (stateQ.error) {
    if (isNotFound(stateQ.error)) {
      return <GameUnavailable gameId={gameId} onRetry={onUnavailable} />;
    }
    return (
      <Shell>
        <p className="font-round text-lg font-bold">読み込めませんでした</p>
        <Button className="font-round mt-4" onClick={() => stateQ.refetch()}>
          もう一度
        </Button>
      </Shell>
    );
  }

  const state = stateQ.data!;
  const submitted = joining || join.isPending;

  const submitJoin = async () => {
    // WebViewや自動入力ではReactのonChangeが発火せず、stateだけが空のまま
    // になることがあるため、送信時は実際のinput要素の値を最優先する。
    const inputValue = document.getElementById("name") as HTMLInputElement | null;
    const trimmed = (inputValue?.value || name).trim();
    if (!trimmed) {
      toast.error("名前を入力してください");
      return;
    }
    setJoining(true);
    try {
      const response = await fetch("/api/trpc/bingo.join?batch=1", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify([{ json: { gameId, name: trimmed, theme: themeId } }]),
      });
      const payload = (await response.json()) as Array<{ result?: { data?: { json?: { playerId?: string } } }; error?: { json?: { message?: string } } }>;
      const playerId = payload[0]?.result?.data?.json?.playerId;
      if (!response.ok || !playerId) {
        throw new Error(payload[0]?.error?.json?.message || "参加できませんでした");
      }
      toast.success("参加しました！抽選が始まるまで待ってね");
      onJoined(playerId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "参加できませんでした");
    } finally {
      setJoining(false);
    }
  };

  // 名前を確認してから注意事項を出す
  const openNotice = () => {
    const input = document.getElementById("name") as HTMLInputElement | null;
    if (!(input?.value || name).trim()) {
      toast.error("名前を入力してください");
      return;
    }
    setNotice(true);
  };

  return (
    <Shell>
      <form onSubmit={e => { e.preventDefault(); openNotice(); }} className="w-full max-w-md">
        <div className="text-center">
          <Brand size="md" className="justify-center" />
          <p className="font-round mt-4 text-white/60">
            ゲーム <span className="font-display tracking-[0.2em] text-white">{gameId}</span> に参加します
          </p>
        </div>

        <label className="font-round mt-8 block text-sm font-bold text-white/80" htmlFor="name">
          ニックネーム（会場の画面に表示されます）
        </label>
        <Input
          id="name"
          name="name"
          ref={nameInputRef}
          defaultValue={name}
          onInput={e => setName(e.currentTarget.value)}
          onChange={e => setName(e.target.value)}
          placeholder="例）ゆうき"
          maxLength={30}
          autoComplete="nickname"
          className="font-round mt-2 h-14 rounded-2xl border-white/15 bg-stage-2 text-lg text-white placeholder:text-white/25"
        />

        <p className="font-round mt-6 text-sm font-bold text-white/80">カードデザインを選ぶ</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {CARD_THEMES.map(theme => (
            <ThemeOption key={theme.id} theme={theme} selected={theme.id === themeId} onSelect={() => setThemeId(theme.id)} />
          ))}
        </div>

        <div className="mt-6">
          <ThemePreview theme={CARD_THEMES.find(t => t.id === themeId) ?? CARD_THEMES[0]} />
        </div>

        <Button
          type="button"
          disabled={submitted}
          onClick={openNotice}
          className="font-round mt-6 h-16 w-full rounded-2xl bg-magenta text-xl font-black text-white shadow-[0_12px_40px_-8px_rgba(255,46,147,0.8)] hover:bg-magenta/90"
        >
          {submitted ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Sparkles className="mr-2 h-5 w-5" />}
          このカードで参加する
        </Button>
        <p className="mt-3 text-center text-xs text-white/40">
          すでに {state.drawnNumbers.length} 番が抽選済み ・ 参加後すぐ反映されます
        </p>
      </form>

      {notice && (
        <div role="dialog" aria-modal="true" aria-labelledby="notice-title" className="fixed inset-0 z-50 flex items-center justify-center bg-stage/85 p-5">
          <div className="font-round w-full max-w-sm rounded-3xl border border-white/15 bg-stage-2 p-5">
            <h2 id="notice-title" className="text-xl font-black">参加する前に</h2>
            <p className="mt-3 text-sm leading-7 text-white/80">
              自動確定を有効にしていないと、番号が抽選されてもマスは確定しません。
              <b className="text-amber-300">自分で「押す」までリーチ・ビンゴになりません。</b>
              押すまでは、会場の画面の「ビンゴした人」にも載りません。
            </p>
            <label className="mt-4 flex items-center gap-3 font-bold">
              <input type="checkbox" checked={autoJoin} onChange={e => setAutoJoin(e.target.checked)} className="h-5 w-5 accent-magenta" />
              自動で確定する
            </label>
            <Button
              type="button"
              disabled={submitted}
              onClick={() => {
                localStorage.setItem("bingo-auto", autoJoin ? "1" : "0");
                submitJoin();
              }}
              className="mt-5 h-14 w-full rounded-2xl bg-magenta text-lg font-black text-white hover:bg-magenta/90"
            >
              確認して参加する
            </Button>
            <button type="button" onClick={() => setNotice(false)} className="mt-3 w-full text-sm text-white/60">戻る</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

function ThemeOption({ theme, selected, onSelect }: { theme: CardTheme; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "relative flex flex-col items-center gap-2 rounded-2xl border-2 p-2 transition-all",
        selected ? "border-magenta bg-magenta/10" : "border-white/10 bg-white/[0.03] hover:border-white/25"
      )}
    >
      <span
        className="grid aspect-square w-full grid-cols-3 gap-1 rounded-xl p-1.5"
        style={{ background: theme.bg, border: `1px solid ${theme.border}` }}
      >
        {Array.from({ length: 9 }, (_, i) => (
          <span
            key={i}
            className="rounded-[3px]"
            style={{
              background: i % 4 === 0 ? theme.glow : theme.cellBg,
              border: `1px solid ${theme.cellBorder}`,
            }}
          />
        ))}
      </span>
      <span className="font-round text-xs font-bold text-white">{theme.name}</span>
      {selected && (
        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-magenta">
          <Check className="h-3 w-3 text-white" />
        </span>
      )}
    </button>
  );
}

function ThemePreview({ theme }: { theme: CardTheme }) {
  return (
    <div className="rounded-2xl p-4" style={{ background: theme.bg, border: `2px solid ${theme.border}` }}>
      <div
        className="font-round mb-3 rounded-xl py-1.5 text-center text-sm font-black tracking-[0.35em]"
        style={{ background: theme.headerBg, color: theme.headerInk }}
      >
        BINGO
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {Array.from({ length: 25 }, (_, i) => {
          const hit = [0, 7, 12, 16, 23, 4].includes(i);
          const free = i === 12;
          return (
            <div
              key={i}
              className={cn("flex aspect-square items-center justify-center rounded-lg", hit && "cell-glow")}
              style={
                {
                  background: hit ? theme.glow : theme.cellBg,
                  border: `1.5px solid ${hit ? theme.glow : theme.cellBorder}`,
                  "--glow-soft": theme.glow + "99",
                } as React.CSSProperties
              }
            >
              {free && <span className="font-display text-[7px] text-white">FREE</span>}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-center text-[11px]" style={{ color: theme.subtle }}>
        {theme.description}
      </p>
    </div>
  );
}

/* ---------------- カード画面 ---------------- */

function PlayerGame({
  gameId,
  playerId,
  onInvalid,
  onUnavailable,
}: {
  gameId: string;
  playerId: string;
  onInvalid: () => void;
  onUnavailable: () => void;
}) {
  const meQ = trpc.bingo.me.useQuery(
    { gameId, playerId },
    { staleTime: Infinity, refetchOnWindowFocus: false, retry: (count, err) => (isNotFound(err) ? false : count < 3) }
  );
  const live = useSignal(gameId, () => void stateQ.refetch());
  const stateQ = trpc.bingo.state.useQuery(
    { gameId },
    { refetchInterval: live ? BACKUP_MS : POLL_MS, retry: (count, err) => (isNotFound(err) ? false : count < 3) }
  );
  const touch = trpc.bingo.touch.useMutation();
  const setMark = trpc.bingo.setMark.useMutation();

  // 新規ゲームになったら、配り直されたカードを取り直す
  const round = (stateQ.data as { round?: string } | undefined)?.round;
  const prevRound = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!round) return;
    if (prevRound.current && prevRound.current !== round) {
      // 前のゲームで押したマスを消してから、新しいカードを読み込む
      setMarks({});
      meQ.refetch();
    }
    prevRound.current = round;
  }, [round]);

  const [marks, setMarks] = useState<Marks>({});
  useEffect(() => {
    if (meQ.data?.marks) setMarks(meQ.data.marks);
  }, [meQ.data?.marks]);

  // オンライン表示用に定期的にアクセスを記録
  useEffect(() => {
    touch.mutate({ gameId, playerId });
    const t = setInterval(() => touch.mutate({ gameId, playerId }), TOUCH_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, playerId]);

  // 自分がリセット済みゲームに属していない / ゲームが終了した
  const invalid = isNotFound(meQ.error);
  const gameGone = isNotFound(stateQ.error);
  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  useEffect(() => {
    if (invalid) {
      toast.error("参加情報が見つかりませんでした。もう一度参加してください");
      onInvalid();
    }
  }, [invalid, onInvalid]);

  useEffect(() => {
    if (gameGone) onUnavailableRef.current();
  }, [gameGone]);

  const card = (meQ.data?.card ?? null) as CardCells | null;
  const drawnSet = useMemo(() => new Set(stateQ.data?.drawnNumbers ?? []), [stateQ.data?.drawnNumbers]);
  const latest = stateQ.data?.drawnNumbers.length ? stateQ.data.drawnNumbers[stateQ.data.drawnNumbers.length - 1] : null;
  // 押して確定した番号だけをリーチ・ビンゴの対象にする
  const confirmed = useMemo(
    () => new Set((card ?? []).filter((n, i): n is number => n !== null && !!marks[String(i)] && drawnSet.has(n))),
    [card, marks, drawnSet]
  );
  const [auto, setAuto] = useState(() => localStorage.getItem("bingo-auto") === "1");
  const bingoLines = useMemo(() => (card ? findBingoLines(card, confirmed) : []), [card, confirmed]);
  const reachLines = useMemo(() => (card ? findReachLines(card, confirmed) : []), [card, confirmed]);
  const isBingo = bingoLines.length > 0;
  const [bingoNotice, setBingoNotice] = useState(false);
  const [reachNotice, setReachNotice] = useState(false);
  const bingoNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reachNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 新しい抽選の通知
  const prevLatest = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (!stateQ.data || !card) return;
    const cur = latest;
    if (prevLatest.current !== undefined && cur !== null && cur !== prevLatest.current) {
      if (card.includes(cur)) {
        toast.success(`アタリ！ ${cur} があなたのカードに`, { duration: 4000 });
        if (!isBingo) vibrate(); // ビンゴした人は震わせない
      }
    }
    prevLatest.current = cur;
  }, [latest, card, stateQ.data]);

  // ビンゴ演出（成立した瞬間だけ）
  const wasBingo = useRef(false);
  useEffect(() => {
    if (isBingo && !wasBingo.current) {
      fireConfetti();
      vibrate();
      setBingoNotice(true);
      if (bingoNoticeTimer.current) clearTimeout(bingoNoticeTimer.current);
      bingoNoticeTimer.current = setTimeout(() => setBingoNotice(false), 5000);
    }
    wasBingo.current = isBingo;
  }, [isBingo]);

  const wasReach = useRef(false);
  useEffect(() => {
    const reached = reachLines.length > 0 && !isBingo;
    if (reached && !wasReach.current) {
      setReachNotice(true);
      if (reachNoticeTimer.current) clearTimeout(reachNoticeTimer.current);
      reachNoticeTimer.current = setTimeout(() => setReachNotice(false), 7200);
    }
    wasReach.current = reached;
  }, [reachLines.length, isBingo]);

  useEffect(() => () => {
    if (bingoNoticeTimer.current) clearTimeout(bingoNoticeTimer.current);
    if (reachNoticeTimer.current) clearTimeout(reachNoticeTimer.current);
  }, []);

  const handleTap = (index: number) => {
    const key = String(index);
    // サーバー側でも冪等だが、画面上も一度確定したマスは押せない。
    if (marks[key]) return;
    const color = "red";
    setMarks(m => ({ ...m, [key]: color }));
    setMark.mutate(
      { gameId, playerId, index },
      {
        onSuccess: () => sendSignal(gameId),
        onError: () => {
          setMarks(m => {
            const copy = { ...m };
            delete copy[key];
            return copy;
          });
          toast.error("色を変更できませんでした");
        },
      }
    );
  };

  useEffect(() => {
    localStorage.setItem("bingo-auto", auto ? "1" : "0");
    if (!auto || !card || setMark.isPending || setMark.isError) return;
    const index = card.findIndex((n, i) => n !== null && drawnSet.has(n) && !marks[String(i)]);
    if (index >= 0) handleTap(index);
  }, [auto, card, drawnSet, marks, setMark.isPending, setMark.isError]);

  if (invalid || gameGone) {
    return <Shell><Loader2 className="h-8 w-8 animate-spin text-magenta" /></Shell>;
  }

  if (meQ.isLoading || stateQ.isLoading) {
    return (
      <Shell>
        <Loader2 className="h-8 w-8 animate-spin text-magenta" />
      </Shell>
    );
  }

  if (!meQ.data || !stateQ.data || !card) {
    return (
      <Shell>
        <p className="font-round text-lg font-bold">読み込めませんでした</p>
        <Button
          className="font-round mt-4"
          onClick={() => {
            meQ.refetch();
            stateQ.refetch();
          }}
        >
          もう一度
        </Button>
      </Shell>
    );
  }

  const iAmReach = reachLines.length > 0 && !isBingo;
  // リーチの列で、まだ出ていない番号
  const waiting = [...new Set(reachLines.flatMap(line => line.map(i => card[i]).filter((n): n is number => n !== null && !confirmed.has(n))))];
  const theme = CARD_THEMES.find(t => t.id === meQ.data.theme) ?? CARD_THEMES[0];
  const letter = latest ? columnOf(latest) : null;
  const iHaveIt = latest !== null && card.includes(latest);

  return (
    <div className={cn("relative flex h-[100dvh] flex-col overflow-hidden bg-stage text-white", iAmReach && "reach-screen")}>
      {/* この番号が来たらビンゴになるマスを水色で囲む（マスの順番で指定） */}
      {iAmReach && (
        <style>{[...new Set(reachLines.flat())]
          .filter(i => card[i] !== null && !drawnSet.has(card[i] as number))
          .map(i => `.bingo-compact button:nth-of-type(${i + 1}) { outline: 4px solid #00e5ff; outline-offset: -2px; box-shadow: 0 0 14px 3px #00e5ff; }
.bingo-compact button:nth-of-type(${i + 1})::after { content: "待ち"; position: absolute; bottom: 1px; font-size: 10px; font-weight: 900; color: #00e5ff; }`)
          .join("\n")}</style>
      )}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: "radial-gradient(ellipse 80% 35% at 50% 0%, rgba(255,46,147,0.22), transparent 60%)",
        }}
      />

      {isBingo && (
        <div className="bingo-ribbon relative z-30">
          <div className="flex items-center justify-center gap-2 bg-stage/30 py-1.5 text-sm font-black text-stage">
            <PartyPopper className="h-4 w-4" /> BINGO! ビンゴになりました！
          </div>
        </div>
      )}

      {bingoNotice && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-stage/55 px-4 backdrop-blur-sm">
          <div className="bingo-ribbon rounded-2xl px-7 py-4 text-center font-display text-5xl text-white shadow-2xl sm:text-7xl">
            BINGO!
            <div className="font-round mt-1 text-lg font-black">ビンゴになりました！</div>
          </div>
        </div>
      )}
      {reachNotice && !bingoNotice && (
        <div className="reach-notice pointer-events-none fixed inset-x-0 top-1/3 z-40 overflow-hidden">
          <div className="reach-track font-round text-center text-5xl font-black text-amber-300 drop-shadow-[0_4px_18px_rgba(0,0,0,0.7)] sm:text-7xl">
            リーチ！あと1マス
          </div>
        </div>
      )}

      {/* ほかの参加者のリーチ */}
      <ReachBroadcast players={stateQ.data.players} selfId={playerId} hidden={bingoNotice} className="top-1/2" seconds={3.5} />

      <main className="relative z-10 mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-2 px-3 py-2">
        <div className="font-round flex items-center gap-3">
          <span key={latest ?? "none"} className="pop-in font-display text-5xl leading-none tabular-nums" style={{ color: letter ? COLUMN_COLORS[letter] : undefined }}>
            {latest ?? "—"}
          </span>
          <span className="flex-1 text-xs text-white/60">{latest === null ? "抽選を待っています" : iHaveIt ? "カードにあります" : "カードにありません"}</span>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} className="h-5 w-5 accent-magenta" />
            自動で確定
          </label>
        </div>

        {/* 自分がリーチの間は出し続ける */}
        {iAmReach && (
          <div role="status" className="reach-banner font-round rounded-2xl bg-amber-300 px-3 py-1.5 text-center font-black text-stage">
            <span className="text-xl">🔥 リーチ中！</span>
            <span className="ml-2 text-sm">{waiting.some(n => drawnSet.has(n)) ? "押し待ち" : `${waiting.join("・")} を待っています`}</span>
          </div>
        )}

        {/* カード */}
        <BingoCardView
          card={card}
          theme={theme}
          drawn={drawnSet}
          marks={{ ...marks, "12": "red" }}
          bingoLines={bingoLines}
          onCellTap={handleTap}
          className={cn("bingo-compact mx-auto w-full", iAmReach ? "reach-card max-w-[calc(100dvh-300px)]" : "max-w-[calc(100dvh-250px)]")}
        />
        <div className="mt-auto"><Chat gameId={gameId} playerId={playerId} data={stateQ.data} onSent={() => { sendSignal(gameId); void stateQ.refetch(); }} /></div>
      </main>

    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center bg-stage px-5 py-10 text-white">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(255,46,147,0.25), transparent 60%)",
        }}
      />
      <div className="relative z-10 flex w-full flex-col items-center">{children}</div>
    </div>
  );
}

function vibrate() {
  try {
    navigator.vibrate?.([80, 40, 160]);
  } catch {
    // unsupported
  }
}

function fireConfetti() {
  const colors = ["#ff2e93", "#ffd166", "#4fa3ff", "#33d17a", "#ffa033", "#8b5cf6"];
  confetti({ particleCount: 180, spread: 110, origin: { y: 0.5 }, colors });
  setTimeout(() => confetti({ particleCount: 120, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors }), 300);
  setTimeout(() => confetti({ particleCount: 120, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors }), 500);
}
