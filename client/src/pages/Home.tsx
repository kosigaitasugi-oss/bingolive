import { Brand } from "@/components/bingo/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLastPlayer, saveHostToken } from "@/lib/bingo-storage";
import { trpc } from "@/lib/trpc";
import { normalizeGameCode } from "@shared/bingo";
import { ArrowRight, Loader2, Radio, Smartphone, Ticket } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

export default function Home() {
  const [, navigate] = useLocation();
  const [code, setCode] = useState("");
  const [starting, setStarting] = useState(false);
  const lastPlayer = getLastPlayer();

  const create = trpc.bingo.create.useMutation({
    onSuccess: ({ gameId, hostToken }) => {
      saveHostToken(gameId, hostToken);
      navigate(`/host/${gameId}`);
    },
    onError: error => {
      setStarting(false);
      toast.error(error.message || "ゲームを開始できませんでした");
    },
  });

  const startHost = () => {
    if (starting) return;
    setStarting(true);
    create.mutate();
  };

  const joinWithCode = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeGameCode(code);
    if (normalized.length < 4) {
      toast.error("ゲームコードを入力してください");
      return;
    }
    navigate(`/play/${normalized}`);
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-stage text-white">
      {/* 背景の演出 */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% -10%, rgba(255,46,147,0.28), transparent 60%), radial-gradient(ellipse 60% 40% at 90% 110%, rgba(79,163,255,0.22), transparent 60%)",
        }}
      />
      <div className="bulb-row pointer-events-none absolute inset-x-0 top-0 h-4 opacity-70" />

      <header className="relative z-10 container flex items-center justify-between py-6">
        <Brand />
        <span className="font-round rounded-full border border-white/15 px-3 py-1 text-xs text-white/70">
          ログイン不要・スマホだけで参加
        </span>
      </header>

      <main className="relative z-10 container flex flex-1 flex-col justify-center pb-16 pt-6">
        <div className="grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <p className="font-round mb-4 inline-flex items-center gap-2 rounded-full bg-magenta/15 px-3 py-1 text-sm font-bold text-magenta">
              <Radio className="h-4 w-4" /> 会場みんなでリアルタイム
            </p>
            <h1 className="font-round text-4xl font-black leading-[1.15] sm:text-6xl">
              司会が回す、
              <br />
              <span className="text-magenta">みんな</span>が光る。
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-white/70 sm:text-lg">
              抽選番号は全員のカードにすぐ反映。読み上げれば、みんなのカードのそのマスが光る。
              ビンゴが出た瞬間、その人の名前が会場の画面に映ります。
            </p>

            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Button
                size="lg"
                onClick={startHost}
                disabled={starting}
                className="font-round h-16 rounded-2xl bg-magenta px-8 text-lg font-black text-white shadow-[0_12px_40px_-8px_rgba(255,46,147,0.8)] hover:bg-magenta/90"
              >
                {starting ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Radio className="mr-2 h-5 w-5" />}
                ゲームを開く（ホスト）
              </Button>
              {lastPlayer && (
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="font-round h-16 rounded-2xl border-white/20 bg-white/5 px-6 text-base font-bold text-white hover:bg-white/10 hover:text-white"
                >
                  <Link href={`/play/${lastPlayer.gameId}`}>
                    <Ticket className="mr-2 h-5 w-5" />
                    前回のカードに戻る（{lastPlayer.gameId}）
                  </Link>
                </Button>
              )}
            </div>
          </div>

          <form
            onSubmit={joinWithCode}
            className="ticket-notch relative rounded-3xl border border-dashed border-white/20 bg-white/[0.06] p-6 backdrop-blur"
          >
            <div className="flex items-center gap-2 text-white/80">
              <Smartphone className="h-5 w-5 text-bingo-g" />
              <h2 className="font-round text-lg font-bold">参加者の方：ゲームコードで参加</h2>
            </div>
            <p className="mt-2 text-sm text-white/55">
              会場の画面に表示されているコードを入力するか、QR コードを読み取ってください。
            </p>
            <div className="mt-5 flex gap-2">
              <Input
                value={code}
                onChange={e => setCode(e.target.value.toUpperCase())}
                placeholder="例）K7PM2Q"
                maxLength={12}
                autoCapitalize="characters"
                autoComplete="off"
                className="font-display h-14 rounded-xl border-white/15 bg-stage-2 text-center text-xl tracking-[0.3em] text-white placeholder:text-white/25"
              />
              <Button type="submit" size="lg" className="font-round h-14 rounded-xl bg-white px-5 font-bold text-stage hover:bg-white/90">
                参加 <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>

            <div className="mt-8 grid grid-cols-3 gap-3 text-center">
              {[
                { k: "1", t: "QR を読む" },
                { k: "2", t: "名前とカード" },
                { k: "3", t: "光ったらタップ" },
              ].map(step => (
                <div key={step.k} className="rounded-2xl bg-stage-2/80 p-3">
                  <div className="font-display text-2xl text-magenta">{step.k}</div>
                  <div className="font-round mt-1 text-xs text-white/70">{step.t}</div>
                </div>
              ))}
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
