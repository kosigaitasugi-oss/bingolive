import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

type Message = { id: number; name: string; text: string };

export function Chat({ gameId, playerId, hostToken }: { gameId: string; playerId?: string; hostToken?: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/chat?gameId=${gameId}`);
      if (res.ok) setMessages(await res.json());
    } catch {
      // 次の更新で再取得する
    }
  }, [gameId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [load]);

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const res = await fetch("/api/chat", { method: "POST", body: JSON.stringify({ gameId, playerId, hostToken, text }) });
      if (!res.ok) throw new Error();
      setText("");
      await load();
    } catch {
      toast.error("送信できませんでした。もう一度送ってください");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="font-round w-full">
      <ul className="flex h-12 flex-col-reverse overflow-y-auto text-sm leading-6" aria-live="polite">
        {[...messages].reverse().map(m => (
          <li key={m.id} className="break-all"><b className="mr-2 text-amber-300">{m.name}</b>{m.text}</li>
        ))}
      </ul>
      <div className="mt-1 flex gap-2">
        <input value={text} onChange={e => setText(e.target.value)} maxLength={100} placeholder="メッセージ"
          onKeyDown={e => e.key === "Enter" && !e.nativeEvent.isComposing && send()}
          className="h-10 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/5 px-3 text-base text-white" />
        <button type="button" onClick={send} disabled={sending} className="h-10 rounded-xl bg-magenta px-4 font-bold text-white disabled:opacity-50">送信</button>
      </div>
    </div>
  );
}
