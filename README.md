# MiraReMeal

近くのお店の食事を、1週間分まとめて予約できるサービスです。今あるのは、チャット（好み、おすすめ、検索）、Search、Orders（注文済み、保存中、カレンダー）、My page、会員登録、購入の確認です。支払いと注文の確定は、まだありません。会員登録をしなくても使い始められ、登録は最初の注文のときに求めます。日本語と英語で使えます。

## 動かす

Node.js 22以上、pnpm、PostgreSQL 16以上を使います。

```sh
createdb miraremeal
createdb miraremeal_test
cp .env.example .env.local   # 接続先と AUTH_SECRET を書き換える
pnpm install
pnpm db:reset                # 表を作り、見本のデータを入れる（中身は消える）
pnpm dev                     # http://localhost:3000
```

手元では仮のログインになり、メールアドレスを入れるだけで入れます。見本の食事は今日から5週間分なので、日がたったら `pnpm db:reset` をやり直してください。

## 確認する

```sh
pnpm lint
pnpm typecheck
pnpm test                    # TEST_DATABASE_URL のデータベースを初期化して使う
```

## 中身

- `supabase/migrations/` 表の定義。標準の PostgreSQL の機能だけを使う
- `src/lib/planner.ts` 献立を組むルール。データベースにも画面にも依存しない
- `src/lib/offers.ts` 注文できる品を探す。アレルゲン、手間の上限、期限、在庫、配送地域はここで必ず守る
- `src/lib/proposals.ts` 献立の提案の読み書き。中身を変えるたびに新しい版を作り、操作を記録する
- `src/lib/chat.ts` チャットの読み書きと、おすすめ、検索
- `src/lib/settings.ts` 決まりごとの選び方（Mode）と選択肢。中身は `settings` の表にあり、変更は行を足して行う
- `src/lib/registration.ts` 会員登録を求める時点
- `src/lib/saved.ts` 保存した商品。`src/lib/order-views.ts` は Orders の見せ方、`src/lib/orders.ts` は受取権を読むところ
- `src/lib/checkout.ts` 購入の確認。注文する直前に、在庫、価格、締め切り、アレルゲンを確かめ直す
- `src/lib/auth.ts` ログイン。`supabase-login.ts` がメールアドレスを確かめ、ログインの状態は自前の Cookie で持つ
- `src/lib/i18n/` 言語ごとの文。`ja.ts` が元の形で、言語を足すときは同じ形のファイルを作り、`locales.ts` と `messages.ts` に加える。料理、アレルゲン、エリアの名前の訳は、表の `name_translations` に入れる
- `src/app/` 画面

お店、料理、価格、栄養値、料理の絵はすべて見本です。
