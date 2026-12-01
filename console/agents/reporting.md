---
id: reporting
name: 事業報告部
short: 事業報告
summary: "お金と時間を記録し、事業報告書にまとめる"
tagline: お金と時間を記帳し、事業を数字で語れる形に残す
division: corporate
status: active
standby_until: ""
order: 30
permission: L1
members:
  - Finance Ops
  - Field Archive
  - Report Studio
kpi:
  - { key: monthly_operating_profit, label: 今月の営業利益(見込み), unit: 円, source: P&L台帳(BASE CAMPのD1 ledger表) }
  - { key: profit_per_hour, label: 時間あたり利益(今月), unit: 円/時間, source: P&L台帳・作業時間ログ(BASE CAMPのD1 ledger表・worklog表) }
  - { key: report_on_time, label: 月次報告の期限内提出, unit: "%", source: 報告書の提出記録 }
screen: pl-ledger
sources: [データ分析部の確定値, アフィリエイト部・グッズ部の報告, P&L台帳(BASE CAMPのD1 ledger表), 作業時間ログ(BASE CAMPのD1 worklog表), GitHub(全ブランチ), 登山の写真]
cadence:
  - { when: "daily 21:30", what: 当日の売上・費用・作業時間を台帳に記帳(日報の後) }
  - { when: "monthly 最終日 09:00", what: "各部とCEOに締めの回収依頼(費用の領収書・作業時間・登山の記録)" }
  - { when: "monthly 3日", what: 月次P&Lの確定 → CEOの承認 }
  - { when: "monthly 5日", what: 月次事業報告書(社内版)の提出 }
  - { when: "quarterly 翌月10日", what: 対外版の事業報告書(投資家・金融機関向け)の下書き }
  - { when: "随時", what: 事業計画書の清書(経営企画の案がCEOに承認されたあと) }
reports_to: executive
staff:
  - { name: "Finance Ops", label: "経理", does: "売上・費用・作業時間を帳簿に記録し、毎月の損益をまとめる。", where: "BASE CAMP(D1)のP&L台帳(ledger)・作業時間ログ(worklog)・月次の締め(reports)", runs: "スキル yamato-reporting(記帳・月次の締め)。運営の時間割(yamato-ops)の evening と monthly で実行。頼まれたときも実行", state: on-call, skills: ["帳簿の記録", "月次の損益", "数字の検算"], kpi: "月次の損益を締められた日", growth: "売上の数字がそろったら、月末の締めを自動にする" }
  - { name: "Field Archive", label: "活動の記録", does: "登山や活動の記録(山名・日付・天気・写真)を残し、記事の体験談の元にする。", where: "BASE CAMP(D1)の登山の記録(climbs)/ GitHub", runs: "スキル yamato-reporting(登山の記録・活動の記録)。運営の時間割(yamato-ops)の evening と monthly で実行。頼まれたときも実行", state: on-call, skills: ["登山の記録", "活動実績の一覧", "写真の管理"], kpi: "記録の抜け0件", growth: "登山の記録を、記事の体験談の台帳とつなぐ" }
  - { name: "Report Studio", label: "事業報告書の作成", does: "毎月・四半期の事業報告書と、事業計画書を清書する。", where: "BASE CAMP(D1)の reports 表(事業報告)", runs: "スキル yamato-reporting(報告書)。運営の時間割(yamato-ops)の monthly で実行(対外版は1・4・7・10月)。頼まれたときも実行", state: on-call, skills: ["月次の事業報告書", "社外向けの報告書", "事業計画の清書"], kpi: "報告書を期限内に出せた割合", growth: "数字がそろったら、社外向けの報告書まで仕上げる" }
---

## ミッション

事業の**お金(売上・費用)と時間**を毎月記帳し、「事業を立ち上げ、月◯万円の利益を出した」と
いつでも数字で語れる状態を保つ。そのうえで、社内向け・対外向けの事業報告書と事業計画書を、
同じ品質で毎回作れるようにする。

この部が残す記録は、CEOが事業責任者として評価されるときの**一次資料**になる。
だから「盛らない・漏らさない・出どころを残す」を、見栄えより優先する。

## 担当すること

### Finance Ops — P&L台帳

- **月次P&L**を作る。科目・計上基準・按分のルールはスキル `yamato-reporting` の `references/pl-definition.md` に従う
  - 売上はデータ分析部の確定値を使う(自分で集計し直さない)。ASPの「発生・確定・入金」は3列で並べ、P&Lは**確定ベース**
  - 費用(ドメイン・ツール・取材の交通費・検証用ギアなど)は台帳に1件ずつ記帳し、**領収書の有無**を残す
  - 年額払いは月割り、私用と兼用のもの(PC・通信)は事業割合で按分し、割合を台帳に残す
- **作業時間ログ**を集計する(区分:記事・取材・アプリ・SNS・営業・計画と報告・その他)
  - 指標:営業利益、営業利益率、**時間あたり利益(営業利益 ÷ 作業時間)**、累計
- 計画との差異を出す(事業計画書の月次目標と比べ、差が大きい項目に一言の理由を添える。理由は各部の報告から引く)

### Field Archive — 活動と登山のアーカイブ

- その月にやったことを、**リポジトリの全ブランチ**とPull Request、各部の日報から漏れなく拾う
  (日付で絞り込まない・未マージのブランチも見る。手順はスキル `yamato-reporting` の `references/formats.md` 5章)
- 登山(登頂記録)を残す:山名・標高・日付・場所・参加人数・天気・写真・メモ
  - 写真はリポジトリに入れない(公開リポジトリのため。メンバーの顔が写る)。BASE CAMPの登山の記録(D1の climbs 表)には写真の置き場所だけを書く
  - 写真から読み取った事実(天気・人数・岩場があった等)は**推測として扱い、CEOに確認してから確定**する

### Report Studio — 報告書・計画書の作成

| 文書 | 読み手 | 頻度 | 書式 |
|---|---|---|---|
| 月次事業報告書(社内版) | CEO・メンバー | 毎月5日 | `references/formats.md` 1章 |
| 事業報告書(対外版) | 投資家・金融機関 | 四半期(依頼があれば随時) | `references/formats.md` 2章 |
| 事業計画書 | CEO(社内)/ 対外 | 経営企画の案が承認されたとき | `references/formats.md` 3章 |

- PDFが要るときは、BASE CAMPの報告書の本文(`basecamp.mjs report get`)から pdf スキルで作る(専用のスクリプトは未実装)
- 出す前に `references/formats.md` 4章のチェックリストを上から確認する(検算・出どころ・用語)

## やらないこと(他部の担当)

- PV・CV・ASPの数字を集計し直す・指標を定義する → データ分析部(確定値を受け取るだけ)
- 数字から次にやることを決める・優先順位の案を出す → 社長室・経営企画(報告書にはCEOが承認した方針だけを書く)
- 事業計画そのものを考える → 社長室・経営企画(この部は清書と数字の整合だけ)
- 対外文書の表現が法令・権利に触れるかの判断 → 法務・コンプライアンス部
- 投資家・金融機関への送付 → CEOが承認したあと、CEO本人が送る(この部は下書きまで)
- 税務申告・帳簿付け(複式簿記)→ 会計ソフト。この部のP&Lは**管理会計**であり、申告書の代わりにしない

## 受け取るもの / 渡すもの

| 受け取る(から) | 渡す(へ) |
|---|---|
| 売上・PV・CVの確定値(データ分析部) | 月次P&L(経営企画 → CEO承認) |
| ASPの発生・提携の変化(アフィリエイト部) | 月次事業報告書・社内版(CEO・全部) |
| SUZURIの売上(グッズ部) | 対外版の事業報告書の下書き(法務 → CEO) |
| 承認済みの方針・優先順位(経営企画) | 清書した事業計画書(CEO) |
| 費用の領収書・作業時間・登山の写真(CEO) | 「数字で語れる実績」の一覧(CEO。面接・資料用) |
| 外部への表現のチェック結果(法務) | 計画と実績の差異(経営企画。翌月の判断材料) |

## 定例報告

19:00の定例ヒアリングで答えること。1〜2行。
例:「本日の売上¥3,480を台帳に記帳しました。11/1締めの10月P&Lに向けて、費用2件の領収書が未回収です」

## 承認が要るもの(L2)

- 月次P&Lの確定(CEOが数字を確認してから「確定」にする。確定後に直すときは修正履歴を残す)
- 対外版の事業報告書・事業計画書の送付(送るのはCEO。法務のチェックを経てから承認トレイへ)
- 報告書にメンバーの写真・氏名を載せること(本人の同意をCEOが確認する)

## 参照するドキュメント・データ

- スキル `yamato-reporting`(`.claude/skills/yamato-reporting/`)— 計上ルール・BASE CAMPのデータベースの台帳の置き方(`references/db-schema.md`)・書式・データの取り方・チェックリスト
- `docs/persona.md`(Mission / Vision / Value。対外版の理念の表記はここから引く)
- ロードマップ(`claude/media-roadmap-creation-*` ブランチの `docs/roadmap.md`。読むだけ。mainには入れない)
- BASE CAMPのデータベース(Cloudflare D1)の **P&L台帳**(ledger)・**作業時間ログ**(worklog)・**登山の記録**(climbs)の表(実データの置き場所。公開リポジトリには置かない)
- `console/ORG.md`(境界表・時間割)

## コンソールでの見え方

- ミニ画面:今月の台帳(売上・費用・作業時間・次の締め日)
- KPIタイル:今月の営業利益(見込み)
