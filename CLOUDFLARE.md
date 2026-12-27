# Cloudflare Pages + Pages Functions + D1

## 初回設定

1. Cloudflareにログインし、プロジェクトのルートで `pnpm install --frozen-lockfile` を実行します。
2. D1データベースを作成します。
   ```sh
   npx wrangler d1 create bingolive-db
   ```
3. 表示されたD1の `database_id` を `wrangler.toml` の `PLACEHOLDER_D1_DATABASE_ID` と置き換えます。`database_name` は `bingolive-db` のままにしてください。
4. スキーマを適用します。
   ```sh
   npx wrangler d1 migrations apply bingolive-db --remote
   ```
   （ローカル確認時は `--local` を使用します。）
5. Cloudflare PagesでGitリポジトリを接続し、Build commandを `pnpm install --frozen-lockfile && pnpm build:static`、Build output directoryを `dist/public` に設定します。Pages Functionsはリポジトリの `functions/` が自動検出されます。
6. Pagesプロジェクトの **Settings > Functions > D1 database bindings** で、binding名 `DB` にD1 `bingolive-db` を割り当てます。`wrangler.toml`だけでは既存PagesプロジェクトのDashboard binding設定は完了しません。

## ローカル開発・デプロイ

- `pnpm cf:dev` は静的ビルドとPagesローカルサーバーを起動します。ローカルD1を使う場合はWranglerのローカルDBをマイグレーションしてください。
- `pnpm cf:deploy` は `dist/public` と `functions/` をPagesへデプロイします。Cloudflareのアカウント認証（`wrangler login` またはCI用APIトークン）が必要です。
- 本番反映前に、D1へ `migrations/0001_init.sql` が適用済みであることを確認してください。

APIは既存クライアントの `/api/trpc/<procedure>` に対応し、GETの `?input={"json":...}` とPOSTの `{json:...}` を受け付けます。Cloudflare版はCloudflare Runtime非対応のExpress、Drizzle/MySQL、nanoidをimportせず、D1と共有ビンゴロジックだけを使用します。
