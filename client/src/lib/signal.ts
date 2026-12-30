/** Firebase Realtime Database を「内容が変わった」という合図にだけ使う（SDK不要） */
import { useEffect, useRef, useState } from "react";

const DB_URL = "https://bingo-live-games-default-rtdb.asia-southeast1.firebasedatabase.app";
const url = (gameId: string) => `${DB_URL}/signals/${gameId}.json`;

/** ほかの端末に「変わったよ」と知らせる。失敗しても予備の確認で反映される */
export function sendSignal(gameId: string) {
  fetch(url(gameId), { method: "PUT", body: JSON.stringify({ ".sv": "timestamp" }) }).catch(() => {});
}

/** 合図を受けたら onChange を呼ぶ。戻り値は接続できているかどうか */
export function useSignal(gameId: string, onChange: () => void) {
  const callback = useRef(onChange);
  callback.current = onChange;
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const source = new EventSource(url(gameId));
    source.addEventListener("put", () => {
      setConnected(true);
      // 続けて届く合図は1回にまとめる
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        callback.current();
      }, 250);
    });
    source.onerror = () => setConnected(false);
    return () => {
      source.close();
      if (timer) clearTimeout(timer);
    };
  }, [gameId]);

  return connected;
}
