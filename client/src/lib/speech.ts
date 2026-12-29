/** 読み上げ（ブラウザの音声合成）の共通モジュール */

/** 日本語で読み上げる。非対応の端末では何もしない */
export function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  const voice = new SpeechSynthesisUtterance(text);
  voice.lang = "ja-JP";
  voice.rate = 0.9; // 読む速さ（大きいほど速い）
  voice.pitch = 1; // 声の高さ（0〜2）
  voice.volume = 1; // 音量（1が最大）
  window.speechSynthesis.speak(voice);
}
