import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const STAMPS = ["おめでとう", "惜しい！", "負けました", "やばい", "当たれ！", "ドキドキ", "あと少し！", "ナイス！", "次こそ！", "ありがとう"];

type Message = { id: number; name: string; text: string };

type Props = { gameId: string; playerId?: string; data: unknown; onSent?: () => void };

export function Chat({ gameId, playerId, data, onSent }: Props) {
  // メッセージはゲーム状態の取得結果に含まれている
  const received = (data as { chats?: Message[] } | undefined)?.chats ?? [];
  const seen = useRef(new Map<number, number>());
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  received.forEach(m => {
    if (!seen.current.has(m.id)) seen.current.set(m.id, Date.now());
  });
  const messages = received.filter(m => Date.now() - seen.current.get(m.id)! < 8000);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [open, setOpen] = useState(false);

  const send = async (stamp?: string) => {
    const body = stamp ?? text;
    if (!body.trim() || sending) return;
    setSending(true);
    try {
      const res = await fetch("/api/chat", { method: "POST", body: JSON.stringify({ gameId, playerId, text: body }) });
      if (!res.ok) throw new Error();
      if (!stamp) setText(""); // 書きかけの文は残す
      onSent?.();
    } catch {
      toast.error("送信できませんでした。もう一度送ってください");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="font-round relative w-full">
      <ul className="flex h-12 flex-col-reverse overflow-y-auto text-sm leading-6" aria-live="polite">
        {[...messages].reverse().map(m => (
          <li key={m.id} className="break-all"><b className="mr-2 text-amber-300">{m.name}</b>{m.text}</li>
        ))}
      </ul>
      {/* 送信欄は参加者だけ。ホストは読むだけ */}
      {playerId && (
        <>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
            className="mt-1 h-9 w-full rounded-xl border border-white/20 bg-white/5 text-sm font-bold text-white">
            {open ? "▼ 閉じる" : "▲ メッセージを送る"}
          </button>
          {open && (
            <div className="absolute inset-x-0 bottom-full z-30 rounded-2xl border border-white/15 bg-stage-2 p-2">
      {/* 定型文：横にスクロールして選び、タップで送信 */}
      <div className="mt-1 flex gap-2 overflow-x-auto pb-1">
        {STAMPS.map(s => (
          <button key={s} type="button" onClick={() => send(s)} disabled={sending}
            className="h-9 shrink-0 rounded-full border border-white/20 bg-white/5 px-3 text-sm font-bold text-white disabled:opacity-50">
            {s}
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        <input value={text} onChange={e => setText(e.target.value)} maxLength={100} placeholder="メッセージ"
          onKeyDown={e => e.key === "Enter" && !e.nativeEvent.isComposing && send()}
          className="h-10 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/5 px-3 text-base text-white" />
        <button type="button" onClick={() => send()} disabled={sending} className="h-10 rounded-xl bg-magenta px-4 font-bold text-white disabled:opacity-50">送信</button>
      </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
