# ビンゴライブ アーキテクチャ

## 構成

- Frontend: React 19 + Tailwind 4 + wouter (`client/src/pages/Home.tsx`, `Host.tsx`, `Player.tsx`)
- API: tRPC router `bingo.*` in `server/routers.ts`、DB アクセスは `server/bingo.ts`
- DB: MySQL (Drizzle)。`games` / `players` / `draws`
- 共有ロジック: `shared/bingo.ts`（カード生成、ビンゴ判定、テーマ、確定マーク）
- 同期: tRPC query の refetchInterval ポーリング（ホスト 1.5 秒、参加者 1.5 秒）。WebSocket は使わない（小規模会場で十分、運用が単純）。
- QR コード: `qrcode` パッケージでブラウザ側生成。URL は `${location.origin}/play/${code}`。

## データモデル

- `games(id, hostToken, previousId, ...)`: ゲームコードは 6 文字。リセット時は新しい game 行を作る（旧データは残し、previousId でつなぐ）。
- `players(id, gameId, name, theme, card json, marks json, lastSeenAt)`: playerId はサーバー生成のランダム ID。クライアントは localStorage に保存。
- `draws(gameId, number)`: `(gameId, number)` ユニークで重複を DB でも防ぐ。

## API

- `bingo.create` → { gameId, hostToken }
- `bingo.state({ gameId, hostToken? })` → ゲーム状態（抽選番号、参加者、ビンゴ者、自分がホストか）。ホストには各参加者のカードも返す。
- `bingo.draw({ gameId, hostToken })` → 新規番号（残りがなければ null）
- `bingo.reset({ gameId, hostToken })` → 新しい { gameId, hostToken }
- `bingo.join({ gameId, name, theme })` → { playerId, state }
- `bingo.setMark({ gameId, playerId, index })` → マーク色を次の色へ
- `bingo.touch({ gameId, playerId })` → 最終アクセス時刻更新（オンライン人数）

ビンゴ判定はサーバーで全参加者について行い、最初にビンゴした抽選順でホストに表示する。抽選済みマスはゆっくり点滅し、参加者が一度タップすると `marks[index] = "red"` として確定する。確定済みマスへの再タップはサーバー側でも冪等に無視する。

## デザイン

採用スタイル: **「深夜のビンゴホール」** — 会場のプロジェクターで映す漆黒〜ネイビーの舞台に、電光掲示板のような数字と紙吹雪の熱気。候補として (a) 昭和の商店街チラシ風 (p=0.07), (b) 深夜のビンゴホール/ネオン劇場 (p=0.09), (c) 北欧ミニマルのカルチャーセンター (p=0.05) を挙げ、(b) を採用。

- Design Movement: ミッドナイト・ヴェガス劇場 × 電光掲示板。
- Core Principles: 遠くから読める巨大さ / 抽選の一瞬に集中させる / 色で番号を区別 / 情報は層で。
- Color Philosophy: 背景は深いインクネイビー (#0b1020)。主役色は「ビンゴ・マゼンタ」#ff2e93。B=青, I=赤, N=白, G=緑, O=オレンジの公式カラーで列を区別する。
- Layout Paradigm: ホスト画面は左右非対称。左に QR パネルとビンゴ者ボード、右に巨大な数字だけの抽選エリア。抽選と QR の下に 75 マスの「でた数字」ボード。
- Signature Elements: レターボックスのチケット切り欠き、点滅する電球列、抽選時に回転する「ガチャ」数字。
- Interaction Philosophy: 抽選ボタンは大きく、押した瞬間に回転。抽選中にもう一度押すとその場で止まり、参加者カードのマスは一度だけタップして確定する。
- Animation: 抽選時に 0.8 秒数字シャッフル → バウンスで確定。新しいマスはパルス発光 1.2 秒。ビンゴ時は紙吹雪バースト。
- Typography System: 見出しは Archivo Black（太い英字数字）+ Zen Maru Gothic（日本語）、本文は Noto Sans JP。
- Brand Essence: 「みんなの夜を盛り上げる、司会が操るビンゴ台」— 高揚感・即時・お祭り。
- Brand Voice: 短く勢いのある日本語。「抽選する」「次の番号だ！」「BINGO! ゆうきさん」。
- Wordmark & Logo: 赤いボールの「B」と 5×5 の点を組み合わせたマーク。
- Signature Brand Color: ビンゴ・マゼンタ #ff2e93
