# YAMATO OUTDOOR — 作業ルール

Astro(SSG) + microCMS + Cloudflare Pages のアウトドアメディア。

## ブランチ運用

- **`main` が本番。** `main` にpushされた内容がCloudflare Pagesでビルドされ、公開される。
- 作業は `claude/<内容>-<ID>` ブランチで行い、完了・確認後に `main` へマージする。
- **`docs/roadmap.md` を含む `claude/media-roadmap-creation-*` ブランチは `main` にマージしない。**
  事業ロードマップは社内の検討用ドキュメントであり、公開リポジトリの本流には載せない方針。
- `main` へ入れる前に必ず `npm run build` が通ることを確認する。

## サイトの階層

```
/                                      トップ(ジャンルを選ぶ)
/mountain-climbing/                    ジャンル(登山 / 釣り fishing / キャンプ camp)
/mountain-climbing/gear/               ジャンル内のカテゴリ
/mountain-climbing/gear/<記事slug>/     記事
```

- ジャンルは `src/lib/taxonomy.ts` で固定(3つ。写真とコピーが要るため)。
- カテゴリはmicroCMSの `categories` で増やす。どのジャンルに属するかは
  カテゴリの `genre` フィールド(`mountain-climbing` / `fishing` / `camp`)で決まる。
  未設定のときは `taxonomy.ts` のフォールバック表で解決する。
- 旧URL(`/articles/...` `/category/...`)は `public/_redirects` で301転送している。

## 記事の追加

- **記事本文はmicroCMSに入れる。** リポジトリ側にはページを作らない。
  microCMSで公開 → 再ビルドで反映される(`docs/workflow.md` 参照)。
- 例外なし。新しい記事をコードとして追加しないこと(見本記事 night-hike-basics は削除済み)。

## 主要ファイル

| 対象 | 場所 |
|---|---|
| 記事ページのレイアウト | `src/layouts/ArticleLayout.astro` |
| 共通レイアウト・背景の山 | `src/layouts/BaseLayout.astro` |
| ロゴ | `src/components/Logo.astro` / `public/logo.svg` |
| SNSのURL・並び順 | `src/lib/site.ts` |
| 目次生成・本文HTMLの加工 | `src/lib/article.ts` |
| スタイル | `src/styles/global.css`(全体) / `src/styles/article.css`(記事) |
| 読者ペルソナ・編集方針 | `docs/persona.md` |
| 記事ごとの設計ドキュメント(ペルソナの具体化・SERP調査・見出し構成の根拠・内部リンク計画) | `docs/articles/<記事スラッグ>.md`(`docs/articles/README.md` 参照) |
| 文体・表記・記事タグのルール | `docs/tone-and-manner.md` |
| 記事制作パイプライン(設計・共通ルール・文体基準) | `docs/content-pipeline/`(README / rules.md / style-guide.md) |
| パイプラインの実行・学習 | `.claude/skills/article-pipeline/` / `.claude/skills/article-learn/` + `.claude/agents/article-*.md` |
| 計測タグ・CV・SEO基盤の設定手順 | `docs/analytics.md` |
| 公開までの手順 | `docs/workflow.md` |
| 下書きプレビュー | `src/pages/preview/index.astro`(表示) + `functions/api/draft.js`(取得) |
| 計測タグのID・外部送信の一覧 | `src/lib/analytics.ts` |
| タグの読み込み・Consent Mode | `src/components/Analytics.astro` |
| 行動イベント(スクロール・クリック・Web Vitals) | `src/components/AnalyticsEvents.astro` |
| CVの定義 / 行き先 | `src/lib/cv.ts` / `src/lib/site.ts` |
| サイトマップ・RSS・llms.txt | `src/pages/sitemap.xml.ts` / `rss.xml.ts` / `llms.txt.ts` |
| プライバシーポリシー・外部送信の公表 | `src/pages/privacy.astro` |
| トップのスクロール連動セクション(story) | `src/pages/index.astro` + `src/styles/global.css` の`.story-*` |
| トップの背景グレイン(スモッグ)演出 | `src/layouts/BaseLayout.astro` の`grainDrift`props + `.scenery__grain-drift` |
| Aboutの5カラムグリッド・点の背景・登場アニメ | `src/pages/about.astro` + `src/styles/global.css` の`.about-page` / `.about-grid` / `.dots-layer` / `[data-anim]` |
| トップのカバー動画(雲が動くシネマグラフ) | `src/pages/index.astro` の`<section class="cover cover--video">` + `public/media/hero/01-mist.mp4` |
| 記事を書いて予約公開する手順(AI) | `.claude/skills/write-article/brief.md`(2026-12〜の正)/ `SKILL.md`(承認トレイの修正依頼) |
| 記事の画像・図解のデザイン | `docs/design.md` |
| 記事のURL・役割・内部リンクの配置図 | `docs/content-pipeline/content-plan.md` |
| AIエージェントの組織・部の定義 / 管理コンソール「BASE CAMP」 | `console/ORG.md` / `console/agents/<部>.md` / `console/README.md`(別アプリ。公開サイトのビルドには含まれない) |
| BASE CAMPのBIタブ(GA4・GSC・Bingの日次をD1に貯める・計測の健康診断) | `console/server/bi.js` / `console/src/pages/bi.astro` / 設計と不備の診断は `console/BI.md` |
| AIメンバーのタレント管理「Talent」(誰が・どこで・どんなスキルで動くか) | 各部の `console/agents/<部>.md` の `staff`(人事部 `console/agents/hr.md` が管理)→ コンソールの `/people/` |

## 過去デザインのアーカイブ

A/Bテストや見比べ用に、過去のトップページ構成をブランチで保存してある。
`main` にはマージしないが、Cloudflare Pagesの自動プレビューでいつでも見られる。

| ブランチ | 内容 |
|---|---|
| `design-archive/static-grid-top` | ジャンル選択が3枚の静止カードだったバージョン(スクロール連動にする直前の状態) |

新しいバリエーションを保存したいときは、同じ要領で `design-archive/<内容>` ブランチを
`main` から切って push する。

## デザインの約束

- 背景の山は写真を使わず、SVGのシルエットとぼかした霧で作る。
  **等間隔の三角形を並べない**(反復するとすぐ図形の並びに見える)。
- フォントは 見出し(和文の大きいコピー)=Zen Old Mincho / 本文=Zen Kaku Gothic New /
  欧文=Schibsted Grotesk(北欧系のグロテスク。旧Barlow Condensedから変更)。
  Valueの四字熟語のように中くらいの和文は、明朝だと硬いので字間を開けたゴシックにする。
- 目次に出すのは `h2` のみ。
- **背景に重い処理を足さない。** SVGのぼかしフィルタ(`feGaussianBlur`)や
  全画面の `mix-blend-mode` をアニメーションさせると、スクロールが5fpsまで落ちる。
  背景は `public/scenery.svg` に焼き込んだ静止画とし、動かすのは transform だけにする。
  `mix-blend-mode` と `scale` を使ったtransformアニメーションは、GPUが弱い環境だと
  それだけでfpsが半分以下になることを実測済み(`.cover::after` の霧は
  `mix-blend-mode`なし・`scale`なし・単一グラデーション1層に抑えている)。
  背景アニメーションのレイヤー数は「`.scenery__drift`3層 + カバー写真の霧1層」の
  4層までで動作確認済み。増やす場合は必ずスクロール中のfpsを計測してから入れる。
  **アニメーションする層の「合計面積」にも要注意。** ノイズ/グレイン画像を
  画面全面(inset:0)でopacityアニメーションさせただけで、transformもblendも
  使っていないのに 60fps→30fps 前後まで落ちることを実測した(GPUが弱い環境)。
  高さを35vh程度の帯に絞ったら60fpsに戻った。また、同じ合計面積でも
  「1枚の大きいレイヤー」より「2枚に分けたレイヤー」の方が遅かった
  (レイヤーを増やすこと自体にも固定コストがある)ので、演出は面積を絞った
  1枚にまとめるのが安全。`.scenery__grain-drift`(トップページ限定の
  背景グレイン)はこの制約に沿って「35vh・1枚・opacityのみ」で実装している。
  また、`body::before`の暗幕(z-index:-1)が`.scenery`(z-index:-2)を覆うため、
  `.scenery`の中に置いた要素は不透明度をいくら上げても暗幕の下に沈んで見えない。
  暗幕より視認性を出したい演出は`.scenery`の外に出し、`z-index:0`以上にする。
  **`position:sticky`のヘッダー付近(カバー上部30%未満)にアニメーション層を
  置かない。** `.cover::after`をカバー上部(top:6%)に置いたところ、opacityや
  アニメ速度を変えても実測でfpsが60→40台まで落ちた。位置をヘッダーから
  離す(top:40%程度)だけでfpsが戻ったので、原因は面積でも不透明度でもなく
  「stickyヘッダーの近くで動いている」こと自体にあるらしい。カバー写真で
  何かを動かすときは、上から30〜40%より下に置く。
- **Aboutだけは「5カラムの正方グリッド＋点の背景」で組む。** 1セルの辺は
  `(ページ幅 - 左右マージン) / 5` で、行の高さにも同じ値を使う。点はセルの交点に
  置いた静止した背景画像1枚(`.dots-layer`)で、アニメーションさせない。
  背景の山のシルエットと点は同居できないので、AboutはBaseLayoutの`plain`で
  山と暗幕を外している。テキストの枠の行数は中身の高さからJSで決める
  (`.js-auto-height`)。セクション見出しは`position:sticky`だが、画面が狭いと
  本文が見出しの裏を通るので、48rem以下では通常配置に戻している。
- **`overflow-x`だけを`visible`以外にした要素を、ページ全体を覆うような大きい
  ラッパーに置かない。** `overflow-y`を指定せず`overflow-x: clip`(または`hidden`)
  だけ設定すると、iOS Safariがその要素を独立したスクロールコンテナとして
  扱うことがあり、スマホでページ下端(フッター手前)までスクロールできず
  弾かれて戻される不具合につながる。実際に`.about-page`(Aboutの全セクションを
  包む要素)に横あふれ対策として付けていた`overflow-x: clip`が原因と判断して
  外した。横あふれを防ぎたいときは、その指定に頼らず`--grid-cell`のような
  幅計算(スクロールバー幅を差し引いた`100vw`基準)側で解決する。
- **ヘッダーのモバイル表示は`.site-nav a:nth-child(n + 4)`で4つ目以降(About)だけを
  隠し、ジャンル3つ(登山/釣り/キャンプ)は常に出す。**
  3項目だと375px幅でぎりぎりなので、44rem以下でロゴ幅(7.25rem)・字間・間隔を詰め、
  さらに22.5rem以下で二段階目の縮小をかけている。ここを緩めると「キャンプ」が
  カートアイコンを押し出す。
  新しいリンクをナビに足すと、この間引きで隠れる位置に入る。常時見せたいリンク
  (例: SUZURIのショップへのカートアイコン)は`.site-nav`の外側、
  `.site-header__right`直下に置いて間引きの対象から外す。
  カートアイコンの行き先は`src/lib/site.ts`の`SHOP_URL`(空文字のあいだは
  アイコンごと出さない)。
- SNSの並び順は `SOCIAL_ORDER` に従い、シェアもフォローも同じ順にする。
- **トップのカバー写真の霧は動画(シネマグラフ)で動かしている。** `public/media/hero/01.webp`
  を元にGemini(Veo)で生成した「山頂の雲だけがゆっくり流れる」動画を
  `public/media/hero/01-mist.mp4` に置き、`.cover--video` 修飾クラスを付けた
  トップのカバーだけ `<video autoplay muted loop playsinline poster="01.webp">` に
  差し替えている。動画自体に動きがあるため、写真用のCSS霧(`.cover::after`)は
  `.cover--video::after { content: none; }` で止めている(ジャンルページ・About等、
  動画のない`.cover`にはこれまで通り`.cover::after`の霧が効く)。
  動画は`ffmpeg`で音声を除去し`-movflags +faststart`を付けて配信用に軽量化(約670KB、
  1280x720/24fps/10秒)。実測でトップ・ジャンル各ページとも idle/scroll とも60fps前後を
  維持できており、動画を1本(サイズを絞った上で)敷くだけなら上記のレイヤー予算の
  対象外(rAFで動かす自前アニメーションではないため)。新しい素材に差し替える際も
  同じ手順(Veoでカバー写真から生成→ffmpegで軽量化→`ffmpeg -i <file>`で
  コーデック/解像度/尺を確認)で問題ない。

## 管理コンソール(console/)の約束

- `console/` は**公開サイトとは別のAstroアプリ**(独自の `package.json`)。社内向けで、別のCloudflareプロジェクト
  (Workers。`console/wrangler.jsonc`。ビルド・デプロイのコマンドは `cd console && …`)からCloudflare Accessの内側で配信する。公開サイトのビルドには含まれない
  (ルートの `tsconfig.json` でも `console` を除外している)。
- 部(エージェント)を増やすときは `console/agents/_template.md` をコピーして1枚足す。コンソールの組織図・
  ダッシュボードに自動で並ぶ。足したら `console/ORG.md` の組織図と境界表も更新する。
- **売上の実データ(ASPのCSV・SUZURIの金額)をリポジトリにコミットしない。** 公開リポジトリのため。
  コンソールの「データ取り込み」はブラウザ内(localStorage)にだけ保存する。
- `console/astro.config.mjs` の `vite.tsconfig` は消さない。消すと親の `tsconfig.json` を読みにいき、
  Pagesのビルドが `Tsconfig not found astro/tsconfigs/strict` で落ちる。
- コンソールにもfps制約(上の「デザインの約束」)を適用する。動かすのは文字の書き換えとopacityだけ。
- **コンソールのAPI(`/api/*`。本体は `console/server/api.js`)は、Cloudflare AccessのJWTを検証してからしか返さない**
  (`console/server/access.js`。`CF_ACCESS_TEAM_DOMAIN` と `ALLOWED_EMAILS` が無ければ閉じる)。この検証を外さない。
  Googleの鍵などは環境変数(シークレット)にだけ置き、ブラウザに渡さない。
- **ダッシュボードの自動チャットは「実データモード」(既定)では、つないだデータで分かることしか言わない。**
  分からないことは「未接続・取得中・取得失敗」と理由を言い、やっていない作業(発注・差し戻し・納品)を報告させない。
  台詞は1文が基本で、CEOが動く必要があるときだけ3〜5文(`console/src/scripts/demo.ts` の `alertsFor` と `GROUNDED`)。
- **YAMATO OUTDOORではNotionを使わない**(2026-12-01 CEOの方針)。承認トレイ・日報・案件台帳・メモは、
  **BASE CAMPのデータベース(Cloudflare D1。表の定義は `console/server/schema.js`)**に置く。コンソールは `console/server/db.js`、
  AIの各部は `node .claude/skills/yamato-ops/basecamp.mjs`(D1のHTTP API。Cloudflareのトークンは環境「YAMATO OUTDOOR」のネットワークシークレット)で読み書きする。
  CEOの判断(承認・修正依頼・差し戻し)はD1に書き戻され、Claudeは「承認トレイを処理して」と頼まれたときにそれを読んで動く(手順は `console/README.md` 11章)。
  依頼を積むときは本文の `json` に変更前/変更後(`diffs`)・納品物の画像URL(`images`)を入れる。
  `preview` は microCMS に実際の下書きがあるときだけ書く(無い下書きのプレビューに飛ばさない)。
- **GA4・Search Consoleの数字は、コンソールのCron(毎朝6:15)がD1の `bi_*` 表に貯める。AIの各部はGoogleの鍵を持たず、D1を読む**
  (`node .claude/skills/yamato-ops/basecamp.mjs sql "SELECT …"`)。鍵はコンソールのCloudflareの変数にだけ置く。止まっている理由は `bi_meta` の `health`(BIタブの健康診断と同じ)。
- 校閲の自動チェックは `console/server/proofread.js`(画面は `/checks/`)。ルールは `docs/tone-and-manner.md` から機械で判定できるものだけ。
- **記事はAIが公開できる品質まで書き、microCMSに入れて毎日予約公開する**(2026-12-04 CEOの方針。1日5本前後)。
  手順と書き方の正は `.claude/skills/write-article/brief.md`(入稿は `publish.mjs`、図解の書き出しは `render.mjs`)。
  **本文は「です・ます調」**(書き手は「YAMATO OUTDOOR編集部」。常体・体言止めは使わない。直し方はスキル `yamato-humanize`)。
  体験・実測はでっち上げない。公開される本文に `【要実測】` などの目印は残さず、公式情報・データ・図解・比較表で書く。
  記事のURLと内部リンクの正は `docs/content-pipeline/content-plan.md`、画像・図解の約束は `docs/design.md`。
  未公開(予約待ち)の記事への内部リンクは、ビルド時に自動で文字に戻る(`src/lib/article.ts` の `unlinkUnpublished`)。
  承認トレイ(`/review/`)は、CEOがレビューしたい記事・修正依頼のときに使う。
- API連携は `console/server/connectors.js`(本体)・`console/src/lib/connectors.ts`(一覧と候補)・
  `console/src/scripts/real.ts`(画面の数字への割り当て)。足したら `cd console && npm test`。
  公開・環境変数の手順は `console/SETUP.md`(CEOが読む前提で、リンク付き・上から順に書く)。

## 計測タグの約束

- **計測タグを足したら、必ず `src/lib/analytics.ts` の外部送信一覧にも1行足す。**
  `/privacy` の公表表はこの配列から生成している。ここを更新しないと、
  電気通信事業法の外部送信規律で求められる「公表内容」が実態とずれる。
- タグのIDは環境変数から読む。**空なら1バイトも出力されない**ので、
  ローカルとPRプレビューでは何も飛ばさない(IDはCloudflareのProductionにだけ入れる)。
- 計測タグは `load` 後のアイドル、または最初の操作まで読み込みを遅らせている。
  LCPとINPに計測の重さを乗せないため。**headで同期的に読ませないこと。**
- 記事本文の外部リンクには `target`/`rel` が自動で付く(`src/lib/article.ts`)。
  ASPのドメインは `rel="sponsored nofollow"` と `data-affiliate`(GA4の`affiliate_network`)になる。
  ASPを増やすときは `src/lib/affiliate.ts` の `AFFILIATE_NETWORKS` に1行足し、
  `console/server/proofread.js` の一覧にも足す(`cd console && npm test` でずれを検出する)。
- **ASPのバナー・かんたんリンク(外部スクリプト)は使わない。** テキストリンクを
  `buy-box`(`docs/workflow.md`)に入れる。リンクコードに付いてくる1x1の計測用画像は
  `article.ts` が自動で外す。残すと記事を開いただけで外部送信が起き、`/privacy` の公表とずれる。
- アフィリエイトを含む記事は、冒頭に `<p class="pr-notice">` を置く(景品表示法)。
- Amazonアソシエイトに参加したら `src/lib/site.ts` の `AMAZON_ASSOCIATE` を `true` にする
  (フッターと `/privacy` にAmazon指定の表記が出る)。参加前に立てない。

## 記事を書くとき

- 文体・表記・記事タグのルールは `docs/tone-and-manner.md`。公開前チェックリストを上から見る。
- `docs/persona.md` と矛盾したら `docs/persona.md` が正。

## その他

- コミットメッセージ・コード内コメントは日本語で書く。
- ビルド出力は `dist/client`(`dist` ではない)。
  `npm run build` の最後で `dist/client/wrangler.json` を消しているのは、
  SSRページが1つも無くなるとアダプタがこれを公開フォルダに書き出してしまい、
  Pagesではそのまま `https://…/wrangler.json` として配信されてしまうため。
- **全ページ静的(SSG)。`export const prerender = false` は使えない。**
  Cloudflare Pagesに配信しているが、AstroのCloudflareアダプタはPagesではなく
  Workers向けに出力するため、SSRページを置いても配信されず404になる。
  サーバー処理が要るものは `functions/` のCloudflare Pages Functionsに寄せる
  (例:下書きプレビューの取得 `functions/api/draft.js`)。
- `/preview/*` は noindex かつ計測タグなし。下書き確認が本番の数字に混ざらないようにしている。
