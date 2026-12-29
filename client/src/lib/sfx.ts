/**
 * 効果音の共通モジュール。
 * - drumroll / reveal : ホストの抽選時のみ使う
 * - levelup          : ビンゴ成立時にホスト・参加者の両方で使う
 */
import { useSyncExternalStore } from "react";

export type SfxName = "drumroll" | "reveal" | "levelup";

const SRCS: Record<SfxName, string> = {
  drumroll: "/drumroll.mp3",
  reveal: "/reveal.mp3",
  levelup: "/levelup.mp3",
};

const VOLUMES: Record<SfxName, number> = {
  drumroll: 0.5,
  reveal: 0.35,
  levelup: 0.4,
};

const SOUND_KEY = "bingolive:sound";
const listeners = new Set<() => void>();
const cache = new Map<SfxName, HTMLAudioElement>();
let unlocked = false;

let soundOn = true;
try {
  soundOn = localStorage.getItem(SOUND_KEY) !== "off";
} catch {
  // localStorage unavailable
}

export function isSoundOn() {
  return soundOn;
}

export function setSoundOn(on: boolean) {
  soundOn = on;
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // ignore
  }
  if (!on) stopAllSfx();
  listeners.forEach(l => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSoundOn(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, isSoundOn, () => true);
  return [on, setSoundOn];
}

function getAudio(name: SfxName): HTMLAudioElement | null {
  if (typeof Audio === "undefined") return null;
  let audio = cache.get(name);
  if (!audio) {
    audio = new Audio(SRCS[name]);
    audio.preload = "auto";
    audio.volume = VOLUMES[name];
    cache.set(name, audio);
  }
  return audio;
}

/** 先読みしておく（ビンゴ音の初回遅延を防ぐ） */
export function preloadSfx(...names: SfxName[]) {
  names.forEach(name => getAudio(name)?.load());
}

/**
 * ブラウザの自動再生制限を解除する。最初のユーザー操作時に一度呼ぶ。
 * 無音で各音を短く再生して再生許可を得る。
 */
export function unlockSfx(...names: SfxName[]) {
  if (unlocked) return;
  unlocked = true;
  names.forEach(name => {
    const audio = getAudio(name);
    if (!audio) return;
    audio.muted = true;
    audio
      .play()
      .then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
      })
      .catch(() => {
        audio.muted = false;
      });
  });
}

export function playSfx(name: SfxName) {
  if (!soundOn) return;
  const audio = getAudio(name);
  if (!audio) return;
  try {
    audio.muted = false;
    audio.pause();
    audio.currentTime = 0;
    void audio.play().catch(() => {
      // 再生がブロックされた場合は無音で続行
    });
  } catch {
    // ignore
  }
}

export function stopSfx(name: SfxName) {
  const audio = cache.get(name);
  if (!audio) return;
  audio.pause();
  audio.currentTime = 0;
}

function stopAllSfx() {
  cache.forEach(audio => {
    audio.pause();
    audio.currentTime = 0;
  });
}
