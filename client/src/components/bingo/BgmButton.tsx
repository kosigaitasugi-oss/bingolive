import { Button } from "@/components/ui/button";
import { Music, Music2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const TRACKS = ["/bgm1.mp3", "/bgm2.mp3", "/bgm3.mp3", "/bgm4.mp3"];

/** BGMのオン / オフ。4曲からランダムに流し、同じ曲は続けない */
export function BgmButton({ ducked }: { ducked: boolean }) {
  const [on, setOn] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const last = useRef(-1);

  const playNext = () => {
    const a = audio.current ?? (audio.current = new Audio());
    let i = Math.floor(Math.random() * TRACKS.length);
    if (i === last.current) i = (i + 1) % TRACKS.length;
    last.current = i;
    a.src = TRACKS[i];
    a.onended = playNext;
    a.volume = ducked ? 0.1 : 0.25;
    a.play().catch(() => {
      setOn(false);
      toast.error("BGMを再生できませんでした");
    });
  };

  // 番号の読み上げ中は音量を下げる
  useEffect(() => {
    if (audio.current) audio.current.volume = ducked ? 0.1 : 0.25;
  }, [ducked]);

  // 画面を離れたら止める
  useEffect(() => () => audio.current?.pause(), []);

  const toggle = () => {
    if (on) audio.current?.pause();
    else playNext();
    setOn(!on);
  };

  return (
    <Button
      variant="outline"
      onClick={toggle}
      aria-pressed={on}
      className="font-round border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
    >
      {on ? <Music className="mr-1 h-4 w-4" /> : <Music2 className="mr-1 h-4 w-4 opacity-40" />}
      BGM {on ? "オン" : "オフ"}
    </Button>
  );
}
