/**
 * BASE CAMPのデータベース(Cloudflare D1)の表の定義。
 *
 * YAMATO OUTDOORでは Notion を使わない(2026-12-01 CEOの方針)。承認トレイ・日報・案件台帳・メモは、
 * すべてこのD1に置く。表は用途(カテゴリ)ごとに分け、混ざらないようにする。
 *
 *   approvals … 承認トレイ(各部がCEOの判断を仰ぐ依頼。1件1行)
 *   reports   … 日報・週報・月次(1日・1週・1か月に1行)
 *   deals     … 案件台帳(アフィリエイト部。1案件1行)
 *   memos     … メモ(CEOの朝活メモ・各部の申し送りなど。category で分ける)
 *   ledger    … P&L台帳(事業報告部。売上・費用を1件1行。売上はデータ分析部の確定値を写す)
 *   worklog   … 作業時間ログ(事業報告部。CEO・各部の作業時間を1件1行)
 *   climbs    … 登山の記録(事業報告部の Field Archive。山名・日付・天気・写真の置き場所。記事の実体験の元になる)
 *
 * コンソール(server/db.js)は起動のたびに CREATE TABLE IF NOT EXISTS で表をそろえる(手でマイグレーションしなくてよい)。
 * AIの各部は .claude/skills/yamato-ops/basecamp.mjs(D1のHTTP API)で同じ表を読み書きする。
 * 列を足すときは、CREATE の列を変えずに、SCHEMA の末尾に ALTER TABLE … ADD COLUMN を足す(すでにある列への ALTER は失敗するので、db.js は ALTER の失敗だけ無視する)。
 */
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    title TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT '承認待ち',
    from_dept TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL DEFAULT '',
    basis TEXT NOT NULL DEFAULT '',
    effect TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    instruction TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT '',
    round INTEGER NOT NULL DEFAULT 0,
    decided_at TEXT,
    detail TEXT NOT NULL DEFAULT '{}',
    history TEXT NOT NULL DEFAULT '[]'
  )`,
  `CREATE INDEX IF NOT EXISTS approvals_state ON approvals (state, created_at)`,
  `CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT '日報',
    date TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT '未読',
    metrics TEXT NOT NULL DEFAULT '{}',
    priorities TEXT NOT NULL DEFAULT '',
    decisions TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS reports_kind_date ON reports (kind, date)`,
  `CREATE TABLE IF NOT EXISTS deals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    asp TEXT NOT NULL DEFAULT '',
    reward TEXT NOT NULL DEFAULT '',
    reward_checked TEXT,
    pillars TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '未申請',
    cookie TEXT NOT NULL DEFAULT '',
    memo TEXT NOT NULL DEFAULT '',
    articles TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS memos (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL DEFAULT 'メモ',
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ledger (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    kind TEXT NOT NULL,
    account TEXT NOT NULL DEFAULT '',
    amount INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '確定',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ledger_date ON ledger (date)`,
  `CREATE TABLE IF NOT EXISTS worklog (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    who TEXT NOT NULL DEFAULT 'CEO',
    dept TEXT NOT NULL DEFAULT '',
    minutes INTEGER NOT NULL DEFAULT 0,
    what TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS climbs (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    mountain TEXT NOT NULL,
    route TEXT NOT NULL DEFAULT '',
    weather TEXT NOT NULL DEFAULT '',
    members TEXT NOT NULL DEFAULT '',
    gear TEXT NOT NULL DEFAULT '',
    photos TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
];

/** 承認トレイの状態・修正の大きさ。この値以外は書かない */
export const STATES = ['承認待ち', '修正依頼', '承認', '差し戻し', '対応済み'];
export const SIZES = ['小さな修正', '大きな修正'];

/** 32桁の16進数のID(コンソールの画面はこの形のIDだけを「本物の依頼」として扱う) */
export const newId = () => crypto.randomUUID().replace(/-/g, '');
