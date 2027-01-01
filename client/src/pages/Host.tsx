import { BgmButton } from "@/components/bingo/BgmButton";
import { Brand } from "@/components/bingo/Brand";
import { NumberBoard } from "@/components/bingo/NumberBoard";
import { QrTicket } from "@/components/bingo/QrTicket";
import { ReachBroadcast } from "@/components/bingo/ReachBroadcast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { COLUMN_COLORS, getHostToken, saveHostToken } from "@/lib/bingo-storage";
import { sendSignal, useSignal } from "@/lib/signal";
import { speak } from "@/lib/speech";
import { playSfx, preloadSfx, stopSfx, useSoundOn } from "@/lib/sfx";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { columnOf, normalizeGameCode, MAX_NUMBER } from "@shared/bingo";
import { Chat } from "@/components/bingo/Chat";
import confetti from "canvas-confetti";
import { Copy, Dices, Home as HomeIcon, Maximize, Mic, MicOff, RotateCcw, Trophy, Users, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Link, useParams } from "wouter";

/** 合図が使えないときの確認間隔 */
const POLL_MS = 1500;
/** 合図が使えるときの予備の確認間隔 */
const BACKUP_MS = 10_000;
/** ドラムロール (drumroll.mp3) の長さに合わせた抽選演出時間 */
const ROLL_MS = 4500;

export default function Host() {
  const params = useParams<{ gameId: string }>();
  const gameId = normalizeGameCode(params.gameId ?? "");
  const [hostToken] = useState(() => getHostToken(gameId));

  const live = useSignal(gameId, () => void stateQ.refetch());
  const stateQ = trpc.bingo.state.useQuery(
    { gameId, hostToken: hostToken ?? undefined },
    {
      refetchInterval: live ? BACKUP_MS : POLL_MS,
      retry: (count, err) => (err as { data?: { code?: string } })?.data?.code === "NOT_FOUND" ? false : count < 3,
    }
  );

  // 確定処理中は画面の状態を固定して、結果が先に盤面へ出ないようにする
  const [held, setHeld] = useState<typeof stateQ.data>(undefined);
  const state = held ?? stateQ.data;
  const drawnSet = useMemo(() => new Set(state?.drawnNumbers ?? []), [state?.drawnNumbers]);
  const rollCandidates = useMemo(
    () => Array.from({ length: MAX_NUMBER }, (_, index) => index + 1).filter(number => !drawnSet.has(number)),
    [drawnSet]
  );
  const latest = state?.drawnNumbers.length ? state.drawnNumbers[state.drawnNumbers.length - 1] : null;
  const isHost = !!state?.isHost;

  // 抽選演出
  const [rolling, setRolling] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [rollDisplay, setRollDisplay] = useState<number>(1);
  const [confirmedRoll, setConfirmedRoll] = useState<number | null>(null);
  const rollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spinTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const rollSession = useRef(0);
  const rollingRef = useRef(false);
  const committingRef = useRef(false);
  /** いま画面に出ている番号。確定を押すとこれが結果になる */
  const shownRef = useRef(1);

  // 効果音のオン / オフ（既定はオン）
  const [soundOn, setSoundOn] = useSoundOn();
  // 読み上げのオン / オフ（効果音とは別に切り替える）
  const [voiceOn, setVoiceOn] = useState(() => localStorage.getItem("bingolive:voice") !== "off");
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) void document.documentElement.requestFullscreen();
    else toast.error("この端末は全画面表示に対応していません");
  };
  const toggleVoice = () => {
    localStorage.setItem("bingolive:voice", voiceOn ? "off" : "on");
    if (voiceOn) window.speechSynthesis?.cancel();
    setVoiceOn(!voiceOn);
  };
  useEffect(() => {
    preloadSfx("drumroll", "reveal", "levelup");
  }, []);

  const draw = trpc.bingo.draw.useMutation();
  const utils = trpc.useUtils();

  const finishRoll = useCallback(async () => {
    if (!rollingRef.current || committingRef.current || !hostToken) return;
    committingRef.current = true;
    if (rollTimer.current) clearTimeout(rollTimer.current);
    rollTimer.current = null;
    setHeld(stateQ.data);
    setRolling(false);
    setCommitting(true);

    const stopSpin = () => {
      if (spinTimer.current) clearInterval(spinTimer.current);
      spinTimer.current = null;
      stopSfx("drumroll");
    };

    // 画面の番号をすぐ確定表示し、保存は後から行う。
    stopSpin();
    const n = shownRef.current;
    setRollDisplay(n);
    setConfirmedRoll(n);
    playSfx("reveal");
    // 効果音と重ならないように少し待つ
    if (voiceOn) setTimeout(() => speak(`${n}番`), 700);

    try {
      const saved = await draw.mutateAsync({ gameId, hostToken, number: n });
      if (saved !== null && saved !== n) {
        setRollDisplay(saved);
        setConfirmedRoll(saved);
      }
      // 再取得を待たず、保存できた番号をすぐ盤面に反映する
      const number = saved ?? n;
      utils.bingo.state.setData({ gameId, hostToken }, old =>
        old && !old.drawnNumbers.includes(number)
          ? { ...old, drawnNumbers: [...old.drawnNumbers, number], remaining: old.remaining - 1 }
          : old
      );
      sendSignal(gameId);
      void stateQ.refetch();
      // 盤面は先に更新し、参加者の画面に届く時間だけ次の抽選を待つ
      setHeld(undefined);
      await new Promise(resolve => setTimeout(resolve, 1000));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "抽選できませんでした");
      setConfirmedRoll(null);
    } finally {
      stopSpin();
      committingRef.current = false;
      rollingRef.current = false;
      setCommitting(false);
      setHeld(undefined);
    }
  }, [draw, gameId, hostToken, stateQ, utils, voiceOn]);

  const handleDraw = useCallback(async () => {
    if (!hostToken || rollingRef.current || committingRef.current || !state) return;
    if (state.remaining <= 0) {
      toast("すべての番号を抽選しました");
      return;
    }
    rollingRef.current = true;
    const session = ++rollSession.current;
    setConfirmedRoll(null);
    setRolling(true);
    playSfx("drumroll");
    const pickCandidate = () => rollCandidates[Math.floor(Math.random() * rollCandidates.length)];
    const showCandidate = () => {
      shownRef.current = pickCandidate();
      setRollDisplay(shownRef.current);
    };
    showCandidate();
    spinTimer.current = setInterval(() => {
      if (rollSession.current !== session || !rollingRef.current) return;
      showCandidate();
    }, 70);
    // 時間経過でも自動確定。途中で押せばその時点で確定する。
    rollTimer.current = setTimeout(finishRoll, ROLL_MS);
  }, [finishRoll, hostToken, rollCandidates, state]);

  const handleRollAreaClick = useCallback(() => {
    if (rollingRef.current) finishRoll();
    else if (!committingRef.current) handleDraw();
  }, [finishRoll, handleDraw]);

  useEffect(
    () => () => {
      if (rollTimer.current) clearTimeout(rollTimer.current);
      if (spinTimer.current) clearInterval(spinTimer.current);
      rollingRef.current = false;
      committingRef.current = false;
      stopSfx("drumroll");
    },
    []
  );

  // スペースキーでも抽選できるように（プレゼン操作向け）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, [role=dialog]")) return;
      e.preventDefault();
      handleDraw();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleDraw]);

  // 新しいビンゴ者の演出
  const knownWinners = useRef<Set<string> | null>(null);
  const [celebrate, setCelebrate] = useState<{ name: string; order: number } | null>(null);
  const celebrateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!state) return;
    const winners = state.bingoWinners;
    if (knownWinners.current === null) {
      knownWinners.current = new Set(winners.map(w => w.id));
      return;
    }
    const fresh = winners.filter(w => !knownWinners.current!.has(w.id));
    knownWinners.current = new Set(winners.map(w => w.id));
    if (fresh.length === 0) return;
    const last = fresh[fresh.length - 1];
    setCelebrate(last);
    fireConfetti();
    playSfx("levelup");
    if (voiceOn) setTimeout(() => speak(`${last.name}さん、ビンゴです`), 1500);
    if (celebrateTimer.current) clearTimeout(celebrateTimer.current);
    celebrateTimer.current = setTimeout(() => setCelebrate(null), 5000);
  }, [state]);

  const reset = trpc.bingo.reset.useMutation({
    onSuccess: ({ gameId: resetId, hostToken: resetToken }) => {
      saveHostToken(resetId, resetToken);
      sendSignal(resetId);
      toast.success("新しいゲームを開始しました");
      // コードは変わらないため、URL遷移ではなく最新状態を再取得する。
      stateQ.refetch();
    },
    onError: error => toast.error(error.message || "リセットできませんでした"),
  });

  const joinUrl = typeof window !== "undefined" ? `${window.location.origin}/play/${gameId}` : "";

  const copyJoinUrl = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      toast.success("参加 URL をコピーしました");
    } catch {
      toast.error("コピーできませんでした");
    }
  };

  if (stateQ.isLoading) {
    return (
      <FullScreen>
        <Dices className="h-10 w-10 animate-spin text-magenta" />
        <p className="font-round mt-4 text-white/70">読み込み中…</p>
      </FullScreen>
    );
  }

  if (stateQ.error || !state) {
    const notFound = (stateQ.error as { data?: { code?: string } } | null)?.data?.code === "NOT_FOUND";
    return (
      <FullScreen>
        <p className="font-round text-2xl font-bold text-white">{notFound ? "ゲームが見つかりません" : "読み込めませんでした"}</p>
        <p className="mt-2 text-white/60">{notFound ? `ゲームコード「${gameId}」は存在しないか、終了しています。` : "通信状況を確認して、もう一度お試しください。"}</p>
        <div className="mt-6 flex gap-3">
          {!notFound && (
            <Button onClick={() => stateQ.refetch()} className="font-round">
              再読み込み
            </Button>
          )}
          <Button asChild variant="outline" className="font-round border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white">
            <Link href="/">
              <HomeIcon className="mr-1 h-4 w-4" /> ホームへ
            </Link>
          </Button>
        </div>
      </FullScreen>
    );
  }

  const spinning = rolling || (committing && confirmedRoll === null);
  const displayNumber = rolling || committing ? rollDisplay : latest;
  const ballColor = displayNumber ? COLUMN_COLORS[columnOf(displayNumber)] : "#ff2e93";
  const onlineCount = state.players.filter(p => p.online).length;

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-stage text-white">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 45% at 22% 0%, rgba(255,46,147,0.22), transparent 60%), radial-gradient(ellipse 50% 40% at 100% 100%, rgba(79,163,255,0.16), transparent 60%)",
        }}
      />

      <header className="relative z-10 flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4 sm:px-6">
        <Link href="/" aria-label="ホーム">
          <Brand size="sm" />
        </Link>
        <div className="flex items-center gap-2 rounded-full border border-white/15 px-3 py-1">
          <span className="text-xs text-white/55">ゲームコード</span>
          <span className="font-display text-lg tracking-[0.2em]">{gameId}</span>
          <button type="button" onClick={copyJoinUrl} className="text-white/60 hover:text-white" aria-label="参加URLをコピー">
            <Copy className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-white/15 px-3 py-1">
          <Users className="h-4 w-4 text-bingo-g" />
          <span className="font-display text-lg">{state.totalPlayers}</span>
          <span className="text-xs text-white/55">人参加中</span>
        </div>
        {!isHost && (
          <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300">
            閲覧モード：ホスト権限がないため抽選できません
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => setSoundOn(!soundOn)}
            aria-label={soundOn ? "効果音をオフにする" : "効果音をオンにする"}
            title={soundOn ? "効果音：オン" : "効果音：オフ"}
            className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={toggleVoice}
            aria-label={voiceOn ? "読み上げをオフにする" : "読み上げをオンにする"}
            title={voiceOn ? "読み上げ：オン" : "読み上げ：オフ"}
            className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
          >
            {voiceOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={toggleFullscreen}
            aria-label="全画面表示を切り替える"
            title="全画面表示"
            className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
          >
            <Maximize className="h-4 w-4" />
          </Button>
          <BgmButton ducked={committing} />
          {isHost && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  className="font-round border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="mr-1 h-4 w-4" /> 新規ゲーム
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="font-round">
                <AlertDialogHeader>
                  <AlertDialogTitle>新しいゲームを開始しますか？</AlertDialogTitle>
                  <AlertDialogDescription>
                    現在の抽選履歴（{state.drawnNumbers.length} 番）がリセットされ、参加者 {state.totalPlayers} 人のカードが配り直されます。この操作は元に戻せません。
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>キャンセル</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-magenta hover:bg-magenta/90"
                    onClick={() => reset.mutate({ gameId, hostToken: hostToken ?? "" })}
                  >
                    リセットして開始
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </header>

      <main className="relative z-10 flex flex-1 flex-col gap-4 px-4 pb-4 sm:px-6">
        <div className="grid flex-1 grid-cols-[26%_minmax(0,1fr)_24%] gap-1.5 sm:gap-4">
          {/* QRコードを左、抽選を右 */}
          <aside className="contents">
            <div className="order-1 mx-auto w-full min-w-0 max-w-sm">
              <QrTicket url={joinUrl} code={gameId} />
              <p className="mt-2 text-center text-xs text-white/45">
                参加者 {state.totalPlayers} 人 ・ いま接続中 {onlineCount} 人
              </p>
            </div>
            <div className="order-3 min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-1.5 sm:rounded-[28px] sm:p-4">
              <div className="mb-3 flex flex-wrap items-center gap-1 sm:gap-2">
                <Trophy className="h-5 w-5 text-amber-300" />
                <h2 className="font-round text-xs font-bold sm:text-lg">ビンゴした人</h2>
                <span className="font-display ml-auto text-2xl text-amber-300">{state.bingoWinners.length}</span>
              </div>
              {state.bingoWinners.length === 0 ? (
                <p className="py-6 text-center text-sm text-white/40">まだビンゴはいません。抽選を進めよう！</p>
              ) : (
                <ol className="flex max-h-[28vh] flex-col gap-2 overflow-y-auto lg:max-h-[30vh]">
                  {[...state.bingoWinners].reverse().map(w => (
                    <li key={w.id} className={cn("pop-in font-round flex items-center gap-1 rounded-xl px-1.5 py-1 text-xs font-black sm:gap-3 sm:rounded-2xl sm:px-4 sm:py-3 sm:text-xl", w.order === 1 ? "bg-amber-300 text-stage" : "bg-magenta/15 text-white")}>
                      <span className={cn("font-display text-lg", w.order === 1 ? "text-stage" : "text-amber-300")}>{w.order === 1 ? "1st" : `${w.order}位`}</span>
                      <span className="truncate">{w.name}</span>
                      <span className="ml-auto hidden text-sm font-bold opacity-60 xl:inline">BINGO!</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </aside>

          {/* 抽選番号 */}
          <section className="order-2 flex min-w-0 flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] p-1.5 text-center sm:rounded-[28px] sm:p-6">
            <p className="font-round text-sm font-bold tracking-[0.4em] text-white/50">
              {latest === null ? "まだ抽選していません" : "でた番号"}
            </p>
            <div
              key={spinning ? "spinning" : (displayNumber ?? "none")}
              className={cn("mt-3 flex items-baseline gap-3 transition-transform sm:gap-5", !spinning && displayNumber && "pop-in")}
              aria-live="polite"
            >
              {displayNumber ? (
                <span
                  className="font-display tabular-nums text-[min(22vw,36vh)] leading-none"
                  style={{ color: spinning ? "#ffffff" : ballColor, textShadow: spinning ? undefined : `0 0 60px ${ballColor}55` }}
                >
                  {displayNumber}
                </span>
              ) : (
                <span className="font-display text-[min(18vw,30vh)] leading-none text-white/15">—</span>
              )}
            </div>
            {isHost ? (
              <button
                type="button"
                onClick={handleRollAreaClick}
                disabled={committing || (state.remaining <= 0 && !rolling)}
                aria-label={rolling ? "抽選を止めて確定" : committing ? "番号を確定中" : "抽選する"}
                className={cn(
                  "font-round group mt-3 flex min-h-14 w-full max-w-xl flex-wrap items-center justify-center gap-1 rounded-2xl px-1 text-sm sm:mt-6 sm:h-24 sm:gap-3 sm:rounded-3xl sm:text-2xl xl:text-3xl font-black text-white transition-all",
                  "bg-magenta shadow-[0_16px_50px_-10px_rgba(255,46,147,0.9)] hover:brightness-110",
                  "disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none",
                  rolling && "scale-95 cursor-pointer",
                  committing && "cursor-wait opacity-80"
                )}
              >
                <Dices className={cn("h-5 w-5 sm:h-9 sm:w-9", rolling && "animate-spin")} />
                {state.remaining <= 0 && !rolling && !committing ? "全番号 抽選済み" : rolling ? "抽選中…（タップで確定）" : committing ? "保存中…" : "抽選する"}
              </button>
            ) : (
              <p className="font-round mt-6 text-white/50">ホストの抽選を待っています</p>
            )}
            <p className="mt-3 text-xs text-white/40">
              残り {state.remaining} / {MAX_NUMBER} 番 ・ スペースキーでも抽選できます
            </p>
          </section>
        </div>

        <ReachTicker drawn={drawnSet} list={state.players.filter(p => p.reachLines.length > 0 && !p.isBingo)} />

        {/* 抽選とQRコードの下に出た数字 */}
        <section className="rounded-[24px] border border-white/10 bg-white/[0.02] p-3 sm:p-4">
          <h2 className="font-round mb-3 text-sm font-bold tracking-[0.35em] text-white/60">でた数字</h2>
          <NumberBoard drawn={drawnSet} latest={latest} />
        </section>
        {/* スクロールしなくても見えるように画面下に固定 */}
        <div className="sticky bottom-0 z-30 rounded-2xl border border-white/10 bg-stage/95 p-3">
          <Chat gameId={gameId} data={stateQ.data} />
        </div>
      </main>

      {/* ビンゴ演出 */}
      {celebrate && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-stage/70 backdrop-blur-sm">
          <div className="bingo-ribbon font-display pop-in rounded-2xl bg-clip-text px-6 text-[16vw] leading-none text-transparent sm:text-[11vw]">
            BINGO!
          </div>
          <div className="font-round pop-in mt-2 text-[7vw] font-black text-white sm:text-6xl">{celebrate.name} さん</div>
          <div className="font-round mt-4 rounded-full bg-white/10 px-4 py-1 text-white/70">
            {celebrate.order} 人目のビンゴ
          </div>
        </div>
      )}
      <ReachBroadcast
        players={state.players}
        hidden={!!celebrate}
        onReach={names => {
          if (voiceOn) setTimeout(() => speak(`${names.join("、")}、リーチです`), 1200);
          if (!soundOn) return;
          const chime = new Audio("/reach.mp3");
          chime.volume = 0.5; // 読み上げより小さくする
          chime.play().catch(() => {});
        }}
      />
    </div>
  );
}

/** リーチの人の一覧。1行に入りきらないときだけ流す */
function ReachTicker({ list, drawn }: { list: { id: string; name: string }[]; drawn: ReadonlySet<number> }) {
  const box = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);

  // 内容や画面の幅が変わるたびに、入りきるかを測り直す
  useEffect(() => {
    const measure = () => {
      if (box.current && content.current) setOverflow(content.current.scrollWidth > box.current.clientWidth);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  });

  if (list.length === 0) return null;
  return (
    <section ref={box} className="font-round overflow-hidden whitespace-nowrap rounded-2xl border border-amber-300/40 bg-amber-300/10 py-2 text-lg font-bold">
      <style>{"@keyframes reach-marquee { to { transform: translateX(-50%); } }"}</style>
      <div
        className={cn("flex w-max", overflow && "min-w-[200%]")}
        style={overflow ? { animation: `reach-marquee ${Math.max(15, list.length * 5)}s linear infinite` } : undefined}
      >
        {(overflow ? [0, 1] : [0]).map(copy => (
          <div key={copy} ref={copy === 0 ? content : undefined} aria-hidden={copy === 1} className="flex w-max shrink-0 gap-10 px-5">
            {list.map(p => {
              const waiting = (p as { waiting?: number[] }).waiting ?? [];
              return (
                <span key={p.id} className="shrink-0">
                  {p.name} リーチ：<span className="text-amber-300">{waiting.some(n => drawn.has(n)) ? "押し待ち" : waiting.join(",")}</span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function fireConfetti() {
  const colors = ["#ff2e93", "#ffd166", "#4fa3ff", "#33d17a", "#ffa033", "#8b5cf6"];
  confetti({ particleCount: 160, spread: 100, origin: { y: 0.35 }, colors });
  setTimeout(() => confetti({ particleCount: 120, angle: 60, spread: 80, origin: { x: 0, y: 0.6 }, colors }), 250);
  setTimeout(() => confetti({ particleCount: 120, angle: 120, spread: 80, origin: { x: 1, y: 0.6 }, colors }), 400);
}

function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-stage px-6 text-center text-white">{children}</div>
  );
}
