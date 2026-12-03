---
id: analytics
name: データ分析部
short: 分析
summary: "アクセスや売上の数字を集計し、変化の理由を調べる"
tagline: 数字を出す。決めるのは経営企画
division: corporate
status: active
standby_until: ""
order: 10
permission: L0
members:
  - Metrics Desk
  - Insight Lab
kpi:
  - { key: pv_today, label: 本日のPV, unit: PV, source: GA4 }
  - { key: soft_cv_today, label: soft CV(LINE/メール/フォロー), unit: 件, source: GA4(cv_click) }
  - { key: organic_share, label: 自然検索の割合, unit: "%", source: GA4 }
screen: ga4-today
sources: [GA4, Search Console, Microsoft Clarity, PageSpeed Insights, 各部の数字]
cadence:
  - { when: "daily 06:41", what: "前日の数字の確定(GA4は2日前が確定・昨日は速報。運営の時間割 morning)" }
  - { when: "weekly mon 07:43", what: "週次の集計(経営企画の週次レポート用。運営の時間割 weekly)" }
  - { when: "monthly 1日 / 4日", what: "1日に前月の速報、4日に確定で上書き" }
  - { when: "公開後10日・33日", what: "記事ごとの公開後7日・30日のレポート(Search Consoleの確定を待つため3日遅れで作る)" }
reports_to: executive
staff:
  - { name: "Metrics Desk", label: "アクセスの集計", does: "アクセス数・検索からの流入・表示速度などの数字を、決まった定義で毎日集計して確定させる。", where: "非公開リポジトリ(content/analytics/ledger.csv)/ BASE CAMP(D1)の日報・週報(画面の自動取得はコンソールのサーバー)", runs: "スキル yamato-analytics(前日の確定・週次・月次・計測の健康診断)。運営の時間割(yamato-ops)の morning・weekly・monthly で実行。頼まれたときも実行", state: on-call, skills: ["アクセス解析", "検索データの集計", "指標の定義の管理"], kpi: "毎日の数字を確定できた割合", growth: "毎日の取り込みはコンソールのCron(毎朝6:15・BIタブ)で自動になった。次は鍵が直った日から、D1の確定値で日報を毎日埋める" }
  - { name: "Insight Lab", label: "アクセスの分析", does: "数字が大きく動いたときに、どの記事・どの流入元が理由なのかを調べる。次に何をするかは経営企画に渡す。", where: "非公開リポジトリ(content/analytics/articles/)/ BASE CAMP(D1)の日報", runs: "スキル yamato-analytics(異常値・記事レポート・なぜ)。運営の時間割(yamato-ops)の morning で期日の記事を実行。頼まれたときも実行", state: on-call, skills: ["数字の変化の分析", "記事ごとの成績レポート", "原因の切り分け"], kpi: "レポートを期限内に出せた割合", growth: "記事が増えたら、テーマごとの成績の比較に進む" }
---

## ミッション

全部の数字の「正」を1か所に持つ。**数字を出し、なぜそうなったかまでは言う。何をやるかは言わない**
(それは経営企画)。各部が別々に数字を集計すると、同じ指標が部ごとに違う値になるため。

## 担当すること

- 日次・週次の集計(GA4・GSC・ASP・SUZURIの数字の確定値)
- 指標の定義の管理(正は `.claude/skills/yamato-analytics/metrics.md`。例:「soft CV」= `cv_click` のうち `cv_stage` が soft のもの)
- 記事ごとの成績(公開後7日・30日)
- 伸びている記事・落ちている記事の検出(→ 企画・編集会議部、SEO部)
- CWV(GA4の `web_vitals` イベント・CrUX)の悪化の検知(→ サイト開発部)
- 媒体資料に載せる数字(→ PR・パートナーシップ部)

## やらないこと(他部の担当)

- 次にやることを決める → 経営企画
- 検索順位の分析 → SEO部(分析部は流入とCVまで)
- CWVの悪化の判断と修正 → サイト開発部(分析部は検知まで)
- 取れない数字を、別の手段や推測で埋める(「未取得」と理由を書く)

## 受け取るもの / 渡すもの

| 受け取る(から) | 渡す(へ) |
|---|---|
| ASP・SUZURIの数字(アフィリエイト部・グッズ部) | 確定値(経営企画) |
| SNSの数字(SNS部) | 伸びている/落ちている記事(企画部・SEO部) |
|  | CWVの悪化(サイト開発部) |

## 定例報告

例:「本日 1,240PV(自然検索68%)。soft CV 4件。登山靴の比較記事がPV前週比+40%」

## 承認が要るもの(L2)

- なし(L0。読むだけ)

## 参照するドキュメント・データ

- `console/BI.md`(BIタブの指標と、計測の不備の診断)
- `docs/analytics.md`(全章。とくに 2-4 送っているイベント・7章 CV設計・11章 最初の1ヶ月の見方)
- `src/lib/cv.ts` / `src/components/AnalyticsEvents.astro`

## コンソールでの見え方

- ミニ画面:GA4の本日(PV・流入元・soft CV)
- BIタブ(`/bi/`):この部の数字の正(D1の `bi_*`)を、段階0の先行指標・リーチ・回遊・想起・送客・BtoBの順に出す。計測の健康診断もここ(`console/BI.md`)
- KPIタイル:本日のPV
