# 記事を書いて入稿するまでの指示書(2026-12-04〜の書き方)

CEOの方針(2026-12-04):**文体を「です・ます調」に切り替え、実写の写真が無くても図解と借りた画像でリッチにし、毎日予約公開でどんどん出す。**
承認トレイ(CEOのレビュー)は通さず、AIが公開できる品質まで仕上げて microCMS に下書きで入れ、予約公開する。
このファイルは、その書き方の正。`write-article/SKILL.md` の「承認トレイに積む」「【要実測】で空ける」は、この方針では使わない。

## 0. 最初に読む(毎回)

1. `.claude/skills/yamato-humanize/SKILL.md` — 文体(です・ます調)とAIっぽさの直し方。**いちばん大事**
2. `docs/persona.md` — 読者(関西で働きながら月1〜2回、低山〜中級の山を歩く人。登山を始めたばかりの人も多い)
3. `docs/tone-and-manner.md` の 2章(表記)・4章(記事の型)・10章(公開前チェックリスト)
4. `docs/design.md` — 画像・図解・本文の部品
5. `docs/content-pipeline/content-plan.md` — URLと役割と内部リンクの正
6. お手本:サロモンの記事 https://yamato-outdoor.com/mountain-climbing/boots/salomon-hiking-shoes/ (構成・表・画像の使い方。文体は常体なので真似しない)

## 1. 書き手と文体

- 書き手は「YAMATO OUTDOOR編集部」。本文で名乗るときは「編集部では〜と考えています」程度。「筆者」「当サイト」「あなた」は使わない
- **です・ます調。常体の言い切り・体言止めを本文に混ぜない**(見出し・表・箇条書きの短い項目は名詞で終えてよい)
- 1文40〜80字を目安に、理由と結果をつないで書く。短い文の畳みかけ・決めぜりふ・「〜しましょう」は使わない
- **体験をでっち上げない。** 編集部は実際に履いた・登ったとは書かない。「【要実測】」などの目印も残さない(そのまま公開されるため)。
  代わりに、メーカー公式の数字、公的機関のデータ、計算(例:標高が100m上がると気温は約0.6℃下がる)、口コミの傾向(出典つき)で書く
- 価格・仕様は**出典と確認日**を書く(「2026年12月時点」)。確認できない数字は書かない
- 使わない語:最強・保存版・初心者必見・完全ガイド・徹底解説・決定版・神〜

## 2. SEO・AIO/LLMOの型

- タイトル:全角28〜36字。主対策KWを前半に自然な言い方で(「登山 服装」→「登山の服装」)。|(全角縦棒)で副題を付けてよい
- description:80〜130字。何が分かるか・誰向けかを具体的に
- **リード(3〜4段落)**:読者の悩み → 結論を1〜2文 → `.checklist` で「この記事で分かること」4〜6項目
- **最初のh2は結論**:「結論:〜」で始め、早見表(HTMLの `<table>`)を置く。AI検索が引用しやすいように、表の前後に「〜は〜です。」の定義文を1文
- h2は5〜8本。それぞれ、検索した人が知りたい疑問に1つずつ答える(SERPの上位の見出しと「関連する質問」を見て決める)。h3は必要なときだけ
- 競合が答えていない疑問を最低1つ入れる(関西の山での具体例、価格帯ごとの線引き、買い替えの目安、失敗の例 など)
- FAQ(`faq` フィールド)を4〜6問。質問は検索される言い方のまま、答えは2〜4文のです・ます調で、答えを1文目に書く。本文にFAQのh2は作らない
- 分量:本文7,000〜11,000字(HTMLのタグを除く)。冗長にしない。削って成立するなら削る
- 最後のh2は「まとめ」ではなく、内容が分かる見出し(例:「迷ったら30L前後・背面長で選ぶのがおすすめです」)+次に読む記事への誘導

## 3. マーケティングファネルと内部リンク

- `content-plan.md` で自分の記事の役割(ピラー/クラスター/入口)とファネル(知る/比べる/買う)を確認し、それに合った深さで書く
  - 知る:選び方の基準と理由を厚く。最後に「比べる」記事(おすすめ・ブランド)へ誘導
  - 比べる:用途別・価格帯別の具体的なモデル(実在・現行品・公式の仕様)を表で比較。各モデルに向く人・向かない人
  - 買う:ブランドの特徴・シリーズの違い・サイズ感(公式のサイズ表)・どこで買えるか
- 内部リンクは `content-plan.md` の「張るリンク」を全部、本文の文脈の中に張る(`<a href="/mountain-climbing/<カテゴリ>/<slug>/">自然なアンカーテキスト</a>`)。
  まだ公開されていない記事へのリンクでもよい(自動で文字に戻る)。表に無いURLは作らない
- 外部リンクは1記事5〜15本。一次情報(メーカー公式・気象庁・自治体・観光協会・交通機関・山小屋)を優先し、競合のまとめ記事にはリンクしない
- アフィリエイトのリンク・buy-box・pr-notice はまだ入れない(アフィリエイト部が後で入れる)。モデル名は公式ページへ普通にリンクしてよい

## 4. 画像(`docs/design.md`)

ネットワークは開いている。メーカー公式・公式ストア・販売店(Shopifyのストアなど)・Wikimedia Commons・ブログの画像を借りてよい(CEOの方針)。

- 1記事に**図解2〜4枚+写真(借りた画像)3〜8枚+サムネイル1枚**
- 図解:SVG(1080×810)を書き、`node .claude/skills/write-article/render.mjs 図.svg images/図.webp 1600` で書き出す。色・フォントは `docs/design.md` 1章。
  書き出したら画像を見て(Readツールで開く)、文字の重なり・はみ出しがないか確かめる
- 写真:`curl -L -A "Mozilla/5.0" -o raw.jpg <画像URL>` で取り、ImageMagickで比率をそろえて WebP(`docs/design.md` 4章のコマンド)。
  **画像の直後に `<figcaption>画像出典:<a href="元ページURL">サイト名</a></figcaption>`**(Commonsは作者・ライセンスも)。透かし入り・人の顔が分かる写真は使わない
- サムネイル(1600×900・文字なし):ギアの記事は商品写真を暗めの背景に配置した編集画像、ルートの記事はその山の実際の写真。AIで作った画像は使わない
- 本文では `<img src="images/ファイル名.webp" alt="40〜90字" width="…" height="…">` と相対パスで書く(入稿時に自動でアップロードされる)

## 5. 作業の場所と手順

記事1本につきフォルダを1つ作る:`/tmp/claude-0/-home-user-yamato-outdoor/3863e8b6-3b8d-5a87-a9ed-6938690fe325/scratchpad/articles/<slug>/`

```
<slug>/article.json   { "title","slug","description","category","tags":[…],"html","faq":[{"question","answer"}],"thumbnail":"images/thumb.webp","keyword","role","funnel" }
<slug>/images/…       図解(.svgと.webp)と写真(.webp)
<slug>/humanize.md    AI感の点検の結果(候補◯件→直した◯件)
```

1. SERPと一次情報を調べる(WebSearch・WebFetch・curl)。上位10件の見出しの傾向と「関連する質問」をメモ
2. 構成 → 本文 → 図解・画像
3. AI感の点検:`python3 -I .claude/skills/yamato-humanize/check_ai_text.py <slug>/article.json`。**plain(常体)と taigen(体言止め)は0件**にし、ほかの候補も文脈で直す。もう一度かける
4. 校閲チェック:
   ```bash
   cd console && node --input-type=module -e "
   import { checkArticle, RULE_LIST } from './server/proofread.js';
   import { readFileSync } from 'node:fs';
   const a = JSON.parse(readFileSync(process.argv[1], 'utf8'));
   const r = checkArticle({ id: 'draft', ...a, category: { slug: a.category, genre: ['mountain-climbing'] }, contentHtml: a.html, tags: a.tags });
   for (const c of r.checks) if (!c.ok) console.log(RULE_LIST.find((x) => x.key === c.key).label, c.findings);
   " <slug>/article.json; cd ..
   ```
   `pr`(PR表記)と `internal`(未公開記事へのリンク)の指摘は気にしなくてよい。それ以外は直す
5. 入稿(下書き):`node .claude/skills/write-article/publish.mjs <slug>フォルダ`(リポジトリの直下で)。**公開・予約はしない**(まとめてメインのセッションが日付を割り振る)
6. 最後に、書いた記事ごとに「slug・タイトル・字数・図解◯枚・写真◯枚・内部リンク◯本・外部リンク◯本・AI感の点検の件数・入稿の結果」を1行で報告する

## 6. やってはいけないこと

- 体験の捏造(「履いてみた」「登ったら」)。実測値の捏造。存在しないモデル・廃盤品を現行品として紹介すること
- `publish.mjs` 以外で microCMS を書き換えること。公開済みの記事(salomon-hiking-shoes・hiking-gloves-guide・rokko-early-winter-layering)を上書きすること(担当を指定された場合だけ、指示に従う)
- リポジトリのファイルの変更・コミット・push
- 承認トレイへの書き込み
