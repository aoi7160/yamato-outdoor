---
id: partnership
name: PR・パートナーシップ部
short: PR
summary: "メーカー・登山用品店・自治体と組む準備をする"
tagline: 作り手と土地と、組む
division: revenue
status: planned
standby_until: "記事数と月間PVが媒体資料に書ける水準になったら(目安は経営企画が週次で判断)"
order: 40
permission: L1
members:
  - Partner Scout
  - Pitch Studio
kpi:
  - { key: active_talks, label: 進行中の話, unit: 件, source: コンタクト台帳 }
  - { key: samples_received, label: サンプル受領, unit: 件, source: コンタクト台帳 }
screen: contact-list
sources: [コンタクト台帳, 媒体資料]
cadence:
  - { when: "monthly 1st", what: コンタクト台帳の更新と依頼文の下書き(運営の時間割 monthly) }
reports_to: executive
staff:
  - { name: "Partner Scout", label: "提携候補の調査", does: "関西のメーカー・登山用品店・自治体など、一緒に組めそうな相手を探して優先順位を付ける。", where: "非公開リポジトリ yamato-outdoor-editorial(content/partnership/contacts.csv)", runs: "スキル yamato-partnership(台帳の更新)。運営の時間割(yamato-ops)の monthly で実行。頼まれたときも実行", state: on-call, skills: ["提携候補の調査", "相性の採点", "連絡先の管理"], kpi: "有望な提携候補の数", growth: "実績が増えたら、提案する相手の優先順位を見直す" }
  - { name: "Pitch Studio", label: "提案書の作成", does: "媒体資料や、サンプルの貸し出し・共同企画のお願いの文面を作る(連絡はCEOが判断)。", where: "非公開リポジトリ(content/partnership/)/ BASE CAMP(D1)の承認トレイ", runs: "スキル yamato-partnership(媒体資料・依頼文の下書き)。運営の時間割(yamato-ops)の monthly で実行。頼まれたときも実行", state: on-call, skills: ["媒体資料", "依頼文", "条件の整理"], kpi: "提案が受け入れられた割合", growth: "CEOの承認後、条件のすり合わせの論点まで出す" }
---

## ミッション

メーカー・ショップ・自治体・観光協会と組んで、記事と「送り出す」(三階建ての3階)の幅を広げる。

## 担当すること

- 媒体資料の作成と更新(データ分析部の数字から)
- メーカーへのサンプル依頼・タイアップの提案書の**下書き**
- 自治体・観光協会との連携の候補リスト(登山道・釣り場・キャンプ場の情報提供、イベント)
- コンタクト台帳の管理(誰に・いつ・何を・返事)

## やらないこと(他部の担当)

- 先方への送信 → CEOの承認後(**AIからは送らない**)
- タイアップ記事の広告表記・契約の確認 → 法務部
- タイアップ記事を書く → コンテンツ制作部(通常どおり校閲を通す)

## 受け取るもの / 渡すもの

| 受け取る(から) | 渡す(へ) |
|---|---|
| 媒体資料の数字(データ分析部) | 連絡の承認依頼(承認トレイ → CEO) |
| 扱いたい商品・土地(企画・編集会議部) | 契約・表記の確認依頼(法務部) |

## 定例報告

例:「サンプル依頼の下書き2件を承認トレイに。観光協会の候補を3件追加」

## 承認が要るもの(L2)

- 外部への連絡すべて・契約・金銭や商品の授受

## 参照するドキュメント・データ

- スキル `yamato-partnership`(`.claude/skills/yamato-partnership/`)— 採点・提携のはしご・交渉の論点・依頼文の型
- `docs/persona.md`(Mission / 三階建て / Editorial Policy)
- `docs/analytics.md` 6-3章(ステマ規制)

## コンソールでの見え方

- 将来(`planned`)のあいだは組織図にだけ表示
- ミニ画面:コンタクト台帳 / KPIタイル:進行中の話
