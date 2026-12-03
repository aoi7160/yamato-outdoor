/**
 * BIタブ(/bi/)のデータ。GA4・Search Console・Bing・PageSpeed の数字を「日次」でD1に貯め、画面とAIの各部が同じ値を読む。
 *
 * なぜD1に貯めるか:
 *   - Googleの鍵(サービスアカウント)はCloudflareのコンソールにだけ置く。AIの各部(Claudeのセッション)は鍵を持たず、
 *     D1を読むだけで同じ確定値が手に入る(鍵をあちこちに配ると、どこかが古い鍵のまま「未取得」が続く。11月の状態)
 *   - 期間を変えても外部APIを叩き直さないので、回数制限にも当たらない
 *
 * 取り込み:
 *   - 毎朝 06:15(日本時間)に Cron Trigger(wrangler.jsonc の triggers)で dailySync。直近5日を取り直す(GA4は2日・GSCは3日で確定するため、
 *     速報の値が確定の値で上書きされる)。あわせて過去分を28日ずつ遡って埋める(BACKFILL_DAYS まで)
 *   - 画面の「いま取り込む」(POST /api/bi/sync)でも、31日以内の範囲を取り込める
 *
 * 表(server/schema.js):
 *   bi_daily  … 日付×出どころ×指標×内訳(dim)の値。合計は dim=''
 *   bi_pages  … GA4のページ別(日付×パス)
 *   bi_search … Search Consoleのクエリ別・ページ別(日付×種類×キー)
 *   bi_meta   … 最後の取り込み・健康診断・遡った日付
 *   bi_sync   … 取り込みの記録(いつから取れないかを後から辿るため)
 *
 * 指標の定義の正は .claude/skills/yamato-analytics/metrics.md。BIで足した指標の説明は console/BI.md。
 */
import { googleToken, readServiceAccount } from './google.js';
import { CONNECTORS, ymd } from './connectors.js';
import { ensureSchema } from './db.js';
import { newId } from './schema.js';

const DAY = 86_400_000;
const addDays = (date, n) => ymd(new Date(Date.parse(`${date}T12:00:00+09:00`) + n * DAY));
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s ?? ''));
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

/** 過去分をどこまで遡って埋めるか(日)。Search Consoleは16か月まで遡れるが、BIで見るのは前年比まで要らないので120日 */
export const BACKFILL_DAYS = 120;
const CHUNK = 28;

/** AI検索・AIアシスタントからの流入とみなす参照元(公開サイトの src/components/Analytics.astro の AI_HOSTS と同じ) */
export const AI_HOSTS = [
  'chatgpt.com', 'chat.openai.com', 'openai.com', 'perplexity.ai', 'gemini.google.com',
  'copilot.microsoft.com', 'claude.ai', 'grok.com', 'x.ai', 'felo.ai', 'genspark.ai',
  'you.com', 'phind.com', 'andisearch.com', 'iask.ai', 'liner.com',
];
export const isAiSource = (s) => {
  const v = String(s ?? '').toLowerCase().replace(/^www\./, '');
  return AI_HOSTS.some((h) => v === h || v.endsWith(`.${h}`) || v.startsWith(`${h}/`));
};

/** 関西(BtoBの媒体資料で「読者の関西比率」として出す)。GA4の region は英語名 */
export const KANSAI = ['Osaka', 'Hyogo', 'Kyoto', 'Nara', 'Shiga', 'Wakayama'];

/** 指名検索(metrics.md 3-2) */
export const BRAND = /yamato\s*outdoor|ヤマト\s*アウトドア|やまと\s*あうとどあ|yamato-outdoor/i;

/** 記事ページのパス(/<ジャンル>/<カテゴリ>/<スラッグ>/) */
export const ARTICLE_PATH = /^\/(mountain-climbing|fishing|camp)\/[^/]+\/[^/]+\/?$/;

/** ページ別に数えるイベント(公開サイトの src/components/AnalyticsEvents.astro が送っているもの) */
const PAGE_EVENTS = ['page_view', 'article_read', 'related_click', 'toc_click', 'cv_click', 'click_outbound', 'share'];

/** BIで使うGA4のカスタムディメンション(登録していないと内訳が出ない。docs/analytics.md 2-3) */
export const CUSTOM_DIMS = [
  { key: 'cv_id', label: 'CVの種類(cv_id)', why: 'SUZURI送客・問い合わせ・LINE/メール登録を分けて数える' },
  { key: 'cv_stage', label: 'CVの段階(cv_stage)', why: 'soft CV(LINE・メール)と hard CV を分ける' },
  { key: 'affiliate_network', label: 'ASP名(affiliate_network)', why: 'アフィリエイトのクリックをASP別に数える(EPCの分母)' },
  { key: 'link_domain', label: '外部リンクの行き先(link_domain)', why: 'SUZURI・メーカー公式など、どこへ送客したか' },
  { key: 'page_type', label: 'ページ種別(page_type)', why: '記事・一覧・トップで数字を分ける' },
  { key: 'traffic_source_kind', label: '流入種別(traffic_source_kind)', why: 'AI流入をサイト側の判定でも数える(GA4の既定ではreferralに混ざる)' },
];

/* ---------- Googleのエラーを「何をすれば直るか」に寄せる ---------- */

const SETUP = 'console/SETUP.md 手順4';
export function explainGoogle(status, message, what) {
  const m = String(message ?? '');
  if (/invalid_grant|Invalid JWT Signature/i.test(m))
    return { cause: '鍵が無効', detail: `${what}:鍵(サービスアカウントのJSON)が削除・無効化されているか、貼り付けたときに中身が欠けています(${m})`, fix: `Google Cloudで新しい鍵(JSON)を作り、GOOGLE_SERVICE_ACCOUNT_JSON を丸ごと貼り直す(${SETUP}の3・7)` };
  if (/invalid_client|account not found|not found.*service account/i.test(m))
    return { cause: 'サービスアカウントが無い', detail: `${what}:サービスアカウントが削除されています(${m})`, fix: `サービスアカウントを作り直し、GA4・Search Consoleに招待し直す(${SETUP}の2〜6)` };
  if (/SERVICE_DISABLED|has not been used|is disabled|API has not been/i.test(m))
    return { cause: 'APIが無効', detail: `${what}:Google CloudでAPIが有効になっていません(${m.slice(0, 160)})`, fix: `${SETUP}の1のリンクでAPIを有効にする(Admin APIも使うなら analyticsadmin.googleapis.com も)` };
  if (status === 403 || /PERMISSION_DENIED|sufficient permission|does not have/i.test(m))
    return { cause: '権限が無い', detail: `${what}:サービスアカウントがこのプロパティに招待されていません(${m.slice(0, 160)})`, fix: `${SETUP}の5(GA4)・6(Search Console)で、サービスアカウントのメールアドレスを閲覧者/制限付きで追加する` };
  if (status === 404 || /not found/i.test(m))
    return { cause: 'IDが違う', detail: `${what}:プロパティ/サイトが見つかりません(${m.slice(0, 160)})`, fix: 'GA4_PROPERTY_ID(数字)・GSC_SITE_URL を確かめる' };
  if (status === 429) return { cause: '回数制限', detail: `${what}:回数制限(${m.slice(0, 120)})`, fix: '時間をおいて再実行' };
  return { cause: 'エラー', detail: `${what}:${status} ${m.slice(0, 200)}`, fix: '' };
}

class GoogleApiError extends Error {
  constructor(status, message, what) {
    const x = explainGoogle(status, message, what);
    super(x.detail);
    this.status = status;
    this.explain = x;
  }
}

async function readError(res) {
  try {
    const j = await res.json();
    return j?.error?.message ?? j?.error_description ?? j?.error ?? '';
  } catch {
    return '';
  }
}

async function token(env, scope, what) {
  try {
    return await googleToken(env, scope);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new GoogleApiError(401, msg, what);
  }
}

/* ---------- GA4 ---------- */

const ga4Prop = (env) => String(env.GA4_PROPERTY_ID ?? '').replace(/\D/g, '');

async function ga4Call(env, path, body) {
  const t = await token(env, 'https://www.googleapis.com/auth/analytics.readonly', 'GA4');
  const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${ga4Prop(env)}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new GoogleApiError(res.status, await readError(res), 'GA4');
  return res.json();
}

/** 登録済みのカスタムディメンション(customEvent:xxx の xxx)の一覧 */
async function ga4CustomDims(env) {
  const meta = await ga4Call(env, '/metadata');
  return new Set((meta.dimensions ?? []).map((d) => String(d.apiName ?? '')).filter((n) => n.startsWith('customEvent:')).map((n) => n.slice(12)));
}

const gaDate = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const dv = (r, i) => r.dimensionValues?.[i]?.value ?? '';
const mv = (r, i) => Number(r.metricValues?.[i]?.value ?? 0) || 0;

export async function fetchGa4(env, from, to) {
  if (!ga4Prop(env)) throw new GoogleApiError(400, 'GA4_PROPERTY_ID が未設定', 'GA4');
  const custom = await ga4CustomDims(env).catch(() => new Set());
  const dateRanges = [{ startDate: from, endDate: to }];
  const r = (dims, metrics, extra = {}) => ({
    dateRanges,
    dimensions: ['date', ...dims].map((name) => ({ name })),
    metrics: metrics.map((name) => ({ name })),
    limit: 100000,
    ...extra,
  });
  const eventIs = (names) => ({ filter: { fieldName: 'eventName', inListFilter: { values: names } } });

  const a = await ga4Call(env, ':batchRunReports', {
    requests: [
      r([], ['activeUsers', 'newUsers', 'sessions', 'engagedSessions', 'screenPageViews', 'userEngagementDuration', 'active7DayUsers', 'active28DayUsers']),
      r(['sessionDefaultChannelGroup'], ['sessions']),
      r(['sessionSource'], ['sessions']),
      r(['newVsReturning'], ['activeUsers']),
      r(['country', 'region'], ['activeUsers']),
    ],
  });
  const reqB = [
    r(['deviceCategory'], ['activeUsers']),
    r(['pagePath', 'eventName'], ['eventCount'], { dimensionFilter: eventIs(PAGE_EVENTS) }),
    r(['pagePath'], ['activeUsers', 'userEngagementDuration']),
  ];
  const cvDims = ['cv_id', 'cv_stage'].filter((k) => custom.has(k));
  const outDims = ['link_domain', 'affiliate_network'].filter((k) => custom.has(k));
  if (cvDims.length) reqB.push(r(cvDims.map((k) => `customEvent:${k}`), ['eventCount'], { dimensionFilter: eventIs(['cv_click']) }));
  if (outDims.length) reqB.push(r(outDims.map((k) => `customEvent:${k}`), ['eventCount'], { dimensionFilter: eventIs(['click_outbound']) }));
  const b = await ga4Call(env, ':batchRunReports', { requests: reqB });

  const [totals, channels, sources, nvr, regions] = a.reports;
  const [devices, pageEvents, pageUsers, ...rest] = b.reports;
  const cvRep = cvDims.length ? rest.shift() : null;
  const outRep = outDims.length ? rest.shift() : null;

  const daily = [];
  const put = (date, metric, dim, value) => daily.push([date, 'ga4', metric, dim, value]);
  const NAMES = ['users', 'new_users', 'sessions', 'engaged_sessions', 'pv', 'engagement_sec', 'users_7d', 'users_28d'];
  for (const row of totals.rows ?? []) NAMES.forEach((n, i) => put(gaDate(dv(row, 0)), n, '', mv(row, i)));
  for (const row of channels.rows ?? []) put(gaDate(dv(row, 0)), 'channel_sessions', dv(row, 1), mv(row, 0));
  for (const row of sources.rows ?? []) {
    put(gaDate(dv(row, 0)), 'source_sessions', dv(row, 1), mv(row, 0));
    if (isAiSource(dv(row, 1))) put(gaDate(dv(row, 0)), 'ai_source_sessions', dv(row, 1), mv(row, 0));
  }
  for (const row of nvr.rows ?? []) put(gaDate(dv(row, 0)), 'nvr_users', dv(row, 1) || '(not set)', mv(row, 0));
  for (const row of regions.rows ?? []) put(gaDate(dv(row, 0)), 'region_users', `${dv(row, 1)}/${dv(row, 2)}`, mv(row, 0));
  for (const row of devices.rows ?? []) put(gaDate(dv(row, 0)), 'device_users', dv(row, 1), mv(row, 0));
  // 内訳は「2つの欄を | でつなぐ」形にそろえる(登録されていない欄は空)。cv=cv_id|cv_stage、outbound=link_domain|affiliate_network
  const slot = (row, used, keys) => keys.map((k) => (used.includes(k) ? dv(row, used.indexOf(k) + 1) : '')).join('|');
  for (const row of cvRep?.rows ?? []) put(gaDate(dv(row, 0)), 'cv', slot(row, cvDims, ['cv_id', 'cv_stage']), mv(row, 0));
  for (const row of outRep?.rows ?? []) put(gaDate(dv(row, 0)), 'outbound', slot(row, outDims, ['link_domain', 'affiliate_network']), mv(row, 0));

  // イベントの日別合計(ページ別の行を足す)と、ページ別の表
  const pages = new Map();
  const page = (date, path) => {
    const k = `${date}\t${path}`;
    if (!pages.has(k)) pages.set(k, { date, path, pv: 0, users: 0, engaged_sec: 0, reads: 0, related: 0, toc: 0, cv: 0, outbound: 0, share: 0 });
    return pages.get(k);
  };
  const COL = { page_view: 'pv', article_read: 'reads', related_click: 'related', toc_click: 'toc', cv_click: 'cv', click_outbound: 'outbound', share: 'share' };
  const eventTotals = new Map();
  for (const row of pageEvents.rows ?? []) {
    const date = gaDate(dv(row, 0));
    const path = dv(row, 1);
    const ev = dv(row, 2);
    const n = mv(row, 0);
    page(date, path)[COL[ev]] += n;
    const k = `${date}\t${ev}`;
    eventTotals.set(k, (eventTotals.get(k) ?? 0) + n);
  }
  for (const row of pageUsers.rows ?? []) {
    const p = page(gaDate(dv(row, 0)), dv(row, 1));
    p.users += mv(row, 0);
    p.engaged_sec += mv(row, 1);
  }
  for (const [k, n] of eventTotals) {
    const [date, ev] = k.split('\t');
    put(date, 'event', ev, n);
  }
  // 記事のPV・読了・関連記事クリックの日別(読了率・回遊の分母と分子)
  const art = new Map();
  for (const p of pages.values()) {
    if (!ARTICLE_PATH.test(p.path)) continue;
    const cur = art.get(p.date) ?? { pv: 0, reads: 0, related: 0, toc: 0 };
    cur.pv += p.pv;
    cur.reads += p.reads;
    cur.related += p.related;
    cur.toc += p.toc;
    art.set(p.date, cur);
  }
  for (const [date, v] of art) {
    daily.push([date, 'ga4', 'article_pv', '', v.pv], [date, 'ga4', 'article_reads', '', v.reads], [date, 'ga4', 'article_related', '', v.related], [date, 'ga4', 'article_toc', '', v.toc]);
  }
  return { daily, pages: [...pages.values()], custom: [...custom] };
}

/* ---------- Search Console ---------- */

const gscSite = (env) => env.GSC_SITE_URL || 'sc-domain:yamato-outdoor.com';

async function gscQuery(env, body) {
  const t = await token(env, 'https://www.googleapis.com/auth/webmasters.readonly', 'Search Console');
  const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(gscSite(env))}/searchAnalytics/query`, {
    method: 'POST',
    headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, dataState: 'all', type: 'web' }),
  });
  if (!res.ok) throw new GoogleApiError(res.status, await readError(res), 'Search Console');
  return (await res.json()).rows ?? [];
}

const toPath = (u) => {
  try {
    return new URL(u).pathname;
  } catch {
    return String(u ?? '');
  }
};

export async function fetchGsc(env, from, to) {
  const [byDate, byQuery, byPage] = await Promise.all([
    gscQuery(env, { startDate: from, endDate: to, dimensions: ['date'], rowLimit: 1000 }),
    gscQuery(env, { startDate: from, endDate: to, dimensions: ['date', 'query'], rowLimit: 25000 }),
    gscQuery(env, { startDate: from, endDate: to, dimensions: ['date', 'page'], rowLimit: 25000 }),
  ]);
  const daily = [];
  for (const r of byDate) {
    const d = r.keys[0];
    daily.push([d, 'gsc', 'clicks', '', r.clicks], [d, 'gsc', 'impressions', '', r.impressions], [d, 'gsc', 'pos_x_imp', '', r.position * r.impressions]);
  }
  const brand = new Map();
  for (const r of byQuery) {
    if (!BRAND.test(r.keys[1])) continue;
    const cur = brand.get(r.keys[0]) ?? { c: 0, i: 0 };
    cur.c += r.clicks;
    cur.i += r.impressions;
    brand.set(r.keys[0], cur);
  }
  for (const [d, v] of brand) daily.push([d, 'gsc', 'brand_clicks', '', v.c], [d, 'gsc', 'brand_impressions', '', v.i]);
  const search = [
    ...byQuery.map((r) => [r.keys[0], 'query', r.keys[1], r.clicks, r.impressions, r.position]),
    ...byPage.map((r) => [r.keys[0], 'page', toPath(r.keys[1]), r.clicks, r.impressions, r.position]),
  ];
  return { daily, search };
}

/* ---------- Bing(ChatGPTの検索もBingの索引を使うため、LLMOの先行指標として見る) ---------- */

const bingDate = (s) => {
  const ms = Number(String(s ?? '').match(/\/Date\((-?\d+)/)?.[1] ?? NaN);
  return Number.isFinite(ms) ? ymd(new Date(ms)) : '';
};

export async function fetchBing(env, from, to) {
  const site = env.BING_SITE_URL || 'https://yamato-outdoor.com/';
  const res = await fetch(`https://ssl.bing.com/webmaster/api.svc/json/GetRankAndTrafficStats?siteUrl=${encodeURIComponent(site)}&apikey=${encodeURIComponent(env.BING_API_KEY)}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ErrorCode) throw new Error(`Bing:${String(body.Message ?? res.status).replace(/^ERROR!+\s*/, '')}`);
  const daily = [];
  for (const r of Array.isArray(body.d) ? body.d : []) {
    const d = bingDate(r.Date);
    if (!d || d < from || d > to) continue;
    daily.push([d, 'bing', 'clicks', '', r.Clicks ?? 0], [d, 'bing', 'impressions', '', r.Impressions ?? 0]);
  }
  return { daily };
}

/* ---------- D1への書き込み(1文に1000行ずつ JSON で渡す。D1の「1回の呼び出しで50文まで」に収めるため) ---------- */

async function runAll(env, stmts) {
  if (typeof env.DB.batch === 'function') return env.DB.batch(stmts);
  for (const s of stmts) await s.run();
}

function insertJson(env, table, cols, rows) {
  const out = [];
  const sel = cols.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ');
  for (let i = 0; i < rows.length; i += 1000) {
    out.push(env.DB.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) SELECT ${sel} FROM json_each(?)`).bind(JSON.stringify(rows.slice(i, i + 1000))));
  }
  return out;
}

const DAILY_COLS = ['date', 'source', 'metric', 'dim', 'value'];
const PAGE_COLS = ['date', 'path', 'pv', 'users', 'engaged_sec', 'reads', 'related', 'toc', 'cv', 'outbound', 'share'];
const SEARCH_COLS = ['date', 'kind', 'key', 'clicks', 'impressions', 'position'];

async function storeDaily(env, source, from, to, daily, extra = []) {
  await runAll(env, [
    env.DB.prepare('DELETE FROM bi_daily WHERE source = ? AND date BETWEEN ? AND ?').bind(source, from, to),
    ...extra,
    ...insertJson(env, 'bi_daily', DAILY_COLS, daily),
  ]);
}

async function setMeta(env, key, value) {
  await env.DB.prepare('INSERT OR REPLACE INTO bi_meta (key, value, updated_at) VALUES (?, ?, ?)').bind(key, JSON.stringify(value), new Date().toISOString()).run();
}
async function getMeta(env, key) {
  const r = await env.DB.prepare('SELECT value, updated_at FROM bi_meta WHERE key = ?').bind(key).first();
  if (!r) return null;
  try {
    return { ...JSON.parse(r.value), updatedAt: r.updated_at };
  } catch {
    return null;
  }
}

/**
 * from〜to(日本時間・両端を含む)を取り込む。出どころごとに独立して成否を返す(1つ失敗しても他は入れる)。
 * @param {{ from: string, to: string, parts?: string[], trigger?: string }} o
 */
export async function syncRange(env, { from, to, parts = ['ga4', 'gsc', 'bing'], trigger = 'manual' }) {
  if (!isDate(from) || !isDate(to) || from > to) throw Object.assign(new Error('期間の指定が正しくありません(YYYY-MM-DD)'), { status: 400 });
  if (daysBetween(from, to) > 31) throw Object.assign(new Error('1回に取り込めるのは31日までです'), { status: 400 });
  await ensureSchema(env);
  const result = {};
  const record = (id, f) =>
    f()
      .then((rows) => (result[id] = { ok: true, rows }))
      .catch((e) => (result[id] = { ok: false, error: e instanceof Error ? e.message : String(e), cause: e?.explain?.cause ?? '', fix: e?.explain?.fix ?? '' }));

  if (parts.includes('ga4')) {
    if (!env.GOOGLE_SERVICE_ACCOUNT_JSON || !ga4Prop(env)) result.ga4 = { ok: false, skipped: true, error: '未設定(GOOGLE_SERVICE_ACCOUNT_JSON・GA4_PROPERTY_ID)' };
    else
      await record('ga4', async () => {
        const g = await fetchGa4(env, from, to);
        await storeDaily(env, 'ga4', from, to, g.daily, [
          env.DB.prepare('DELETE FROM bi_pages WHERE date BETWEEN ? AND ?').bind(from, to),
          ...insertJson(env, 'bi_pages', PAGE_COLS, g.pages.map((p) => PAGE_COLS.map((c) => p[c]))),
        ]);
        await setMeta(env, 'ga4_custom_dims', { list: g.custom });
        return g.daily.length + g.pages.length;
      });
  }
  if (parts.includes('gsc')) {
    if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) result.gsc = { ok: false, skipped: true, error: '未設定(GOOGLE_SERVICE_ACCOUNT_JSON)' };
    else
      await record('gsc', async () => {
        const g = await fetchGsc(env, from, to);
        await storeDaily(env, 'gsc', from, to, g.daily, [
          env.DB.prepare('DELETE FROM bi_search WHERE date BETWEEN ? AND ?').bind(from, to),
          ...insertJson(env, 'bi_search', SEARCH_COLS, g.search),
        ]);
        return g.daily.length + g.search.length;
      });
  }
  if (parts.includes('bing')) {
    if (!env.BING_API_KEY) result.bing = { ok: false, skipped: true, error: '未設定(BING_API_KEY)' };
    else
      await record('bing', async () => {
        const g = await fetchBing(env, from, to);
        await storeDaily(env, 'bing', from, to, g.daily);
        return g.daily.length;
      });
  }
  const entry = { at: new Date().toISOString(), trigger, from, to, result };
  await env.DB.prepare('INSERT INTO bi_sync (id, ran_at, trigger, range, ok, detail) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(newId(), entry.at, trigger, `${from}..${to}`, Object.values(result).every((r) => r.ok || r.skipped) ? 1 : 0, JSON.stringify(result))
    .run();
  // 記録は直近200件だけ残す
  await env.DB.prepare('DELETE FROM bi_sync WHERE id NOT IN (SELECT id FROM bi_sync ORDER BY ran_at DESC LIMIT 200)').run();
  await setMeta(env, 'last_sync', entry);
  return entry;
}

/** 毎朝の取り込み(Cron)。直近5日を取り直し、過去分を28日ずつ遡り、健康診断の結果を残す */
export async function dailySync(env, now = new Date()) {
  await ensureSchema(env);
  const today = ymd(now);
  const to = addDays(today, -1);
  const recent = await syncRange(env, { from: addDays(today, -5), to, trigger: 'cron' });

  // 遡って埋める(直近の取り込みが成功したときだけ。鍵が壊れているあいだは同じ失敗を重ねない)
  let backfill = null;
  if (recent.result.ga4?.ok || recent.result.gsc?.ok) {
    const done = (await getMeta(env, 'backfilled_to'))?.date ?? addDays(today, -5);
    const limit = addDays(today, -BACKFILL_DAYS);
    if (done > limit) {
      const bTo = addDays(done, -1);
      const bFrom = [addDays(bTo, -(CHUNK - 1)), limit].sort().pop();
      backfill = await syncRange(env, { from: bFrom, to: bTo, trigger: 'backfill' });
      if (Object.values(backfill.result).some((r) => r.ok)) await setMeta(env, 'backfilled_to', { date: bFrom });
    }
  }

  // PageSpeed(CWV)は1日1回、今日の値として残す
  try {
    const p = await CONNECTORS.psi.run(env);
    await storeDaily(env, 'psi', today, today, [
      [today, 'psi', 'score', p.source, p.score],
      [today, 'psi', 'lcp', p.source, p.lcp ?? 0],
      ...(p.inp != null ? [[today, 'psi', 'inp', p.source, p.inp]] : []),
      ...(p.cls != null ? [[today, 'psi', 'cls', p.source, p.cls]] : []),
    ]);
  } catch {
    /* PSIの失敗はBIの本筋ではない(健康診断に出る) */
  }
  const health = await diagnose(env).catch((e) => ({ at: new Date().toISOString(), checks: [], error: String(e) }));
  return { recent, backfill, health };
}

/* ---------- 健康診断(「何が不備か」を画面とAIの両方に出す) ---------- */

/**
 * 計測の設定を上から順に確かめ、ダメなところと直し方を返す。結果は bi_meta の health にも残す(AIの各部が読む)。
 * @returns {Promise<{ at: string, checks: { id: string, label: string, ok: boolean|null, detail: string, fix: string }[] }>}
 */
export async function diagnose(env) {
  const checks = [];
  const add = (id, label, ok, detail, fix = '') => checks.push({ id, label, ok, detail, fix });

  // 1. 鍵
  const sa = readServiceAccount(env);
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) add('key', 'Googleの鍵', false, 'GOOGLE_SERVICE_ACCOUNT_JSON が入っていません', `${SETUP}の3・7`);
  else if (!sa) add('key', 'Googleの鍵', false, 'GOOGLE_SERVICE_ACCOUNT_JSON がJSONとして読めません(貼り付けのときに欠けた・余計な文字が入った)', `鍵のJSONファイルを開いて中身を全部貼り直す(${SETUP}の7)`);
  else {
    let tokenOk = false;
    try {
      await googleToken(env, 'https://www.googleapis.com/auth/analytics.readonly');
      tokenOk = true;
    } catch (e) {
      const x = explainGoogle(401, e instanceof Error ? e.message : String(e), '認証');
      add('key', 'Googleの鍵', false, `${x.detail}`, x.fix);
    }
    if (tokenOk) add('key', 'Googleの鍵', true, `有効(${sa.client_email}・鍵ID ${String(sa.private_key_id ?? '').slice(0, 8)}…・プロジェクト ${sa.project_id ?? '?'})`);
  }
  const keyOk = checks[0].ok === true;

  // 2. GA4
  if (!ga4Prop(env)) add('ga4_prop', 'GA4のプロパティID', false, 'GA4_PROPERTY_ID が入っていません', `GA4の管理 → プロパティの詳細の数字を入れる(${SETUP}の5・7)`);
  else if (!keyOk) add('ga4_prop', 'GA4のプロパティ', null, '鍵が使えないため未確認');
  else {
    let custom = null;
    try {
      custom = await ga4CustomDims(env);
      add('ga4_prop', 'GA4のプロパティ', true, `プロパティ ${ga4Prop(env)} を読めます`);
    } catch (e) {
      const x = e?.explain ?? explainGoogle(0, String(e), 'GA4');
      add('ga4_prop', 'GA4のプロパティ', false, x.detail, x.fix);
    }
    // 2-2. このプロパティが本当にYAMATO OUTDOORか(11月に別サイトのIDが入っていた)
    if (custom) {
      try {
        const t = await googleToken(env, 'https://www.googleapis.com/auth/analytics.readonly');
        const res = await fetch(`https://analyticsadmin.googleapis.com/v1beta/properties/${ga4Prop(env)}/dataStreams`, { headers: { authorization: `Bearer ${t}` } });
        if (!res.ok) {
          // Admin APIが使えないときは、見られているページのパスで判定する(YAMATOのジャンルのURLがあればYAMATOのプロパティ)
          const rep = await ga4Call(env, ':runReport', {
            dateRanges: [{ startDate: '28daysAgo', endDate: 'yesterday' }],
            dimensions: [{ name: 'pagePath' }],
            metrics: [{ name: 'screenPageViews' }],
            limit: 50,
          }).catch(() => ({ rows: [] }));
          const paths = (rep.rows ?? []).map((r) => dv(r, 0));
          const ours = paths.filter((p) => /^\/(mountain-climbing|fishing|camp|about)\//.test(p));
          if (ours.length) add('ga4_site', 'GA4のプロパティがYAMATOのものか', true, `ページのパスがYAMATOのもの(${ours.slice(0, 3).join(' / ')})`);
          else if (paths.length) add('ga4_site', 'GA4のプロパティがYAMATOのものか', false, `見られているページ(${paths.slice(0, 3).join(' / ')})にYAMATOのURLがありません`, 'GA4でYAMATO OUTDOORのプロパティを開き、そのプロパティIDを GA4_PROPERTY_ID に入れ直す');
          else add('ga4_site', 'GA4のプロパティがYAMATOのものか', null, 'ページのデータがまだ無く、確かめられません');
        } else {
          const streams = ((await res.json()).dataStreams ?? []).filter((s) => s.webStreamData);
          const urls = streams.map((s) => `${s.webStreamData.defaultUri ?? ''}(${s.webStreamData.measurementId ?? ''})`);
          const ok = streams.some((s) => /yamato-outdoor\.com/i.test(s.webStreamData.defaultUri ?? ''));
          add('ga4_site', 'GA4のプロパティがYAMATOのものか', ok, ok ? `ストリーム:${urls.join(' / ')}` : `このプロパティのストリームは ${urls.join(' / ') || '(なし)'} で、yamato-outdoor.com ではありません`, ok ? '' : 'GA4でYAMATO OUTDOORのプロパティを開き、そのプロパティIDを GA4_PROPERTY_ID に入れ直す');
        }
      } catch {
        /* Admin APIは任意 */
      }
      // 2-3. データが届いているか
      try {
        const rep = await ga4Call(env, ':runReport', { dateRanges: [{ startDate: '7daysAgo', endDate: 'yesterday' }], metrics: [{ name: 'screenPageViews' }] });
        const pv = mv(rep.rows?.[0] ?? {}, 0);
        add('ga4_data', 'GA4にデータが届いているか(直近7日)', pv > 0, pv > 0 ? `ページビュー ${pv}` : 'ページビューが0です。タグ(GTM)がこのプロパティに送っていないか、内部トラフィックの除外で全部消えています', pv > 0 ? '' : 'GTMのGA4タグの測定IDが、このプロパティのストリームと同じか確かめる(docs/analytics.md 2章)');
      } catch {
        /* 上で失敗済み */
      }
      // 2-4. サイトの自作イベントがGA4まで届いているか(GTMで「カスタムイベント」のトリガーとGA4のイベントタグを作っていないと、page_view しか届かない)
      try {
        const rep = await ga4Call(env, ':runReport', {
          dateRanges: [{ startDate: '28daysAgo', endDate: 'yesterday' }],
          dimensions: [{ name: 'eventName' }],
          metrics: [{ name: 'eventCount' }],
        });
        const seen = new Map((rep.rows ?? []).map((r) => [dv(r, 0), mv(r, 0)]));
        const pv = seen.get('page_view') ?? 0;
        const OWN = ['web_vitals', 'scroll_depth', 'article_read', 'cv_click', 'click_outbound', 'related_click', 'toc_click', 'share'];
        const got = OWN.filter((e) => seen.has(e));
        // web_vitals はタブを離れるたびに送るので、PVが20を超えて0件なら「届いていない」と判断できる
        const ok = got.length > 0 ? true : pv >= 20 ? false : null;
        add(
          'ga4_events',
          'サイトの自作イベントがGA4に届いているか(28日)',
          ok,
          got.length ? `届いている:${got.map((e) => `${e} ${seen.get(e)}`).join('・')}` : `page_view ${pv}件に対し、web_vitals・scroll_depth・cv_click などの自作イベントが0件`,
          ok === false ? 'GTMで「変数(8つ)→ トリガー(カスタムイベント)→ GA4イベントのタグ → 公開」を作る。手順は console/SETUP.md 手順14(読了・回遊・送客がGA4に届くようになる)' : '',
        );
      } catch {
        /* 上で失敗済み */
      }
      const missing = CUSTOM_DIMS.filter((d) => !custom.has(d.key));
      add('ga4_dims', 'GA4のカスタムディメンション', missing.length === 0, missing.length ? `未登録:${missing.map((d) => d.label).join('・')}` : `登録済み:${CUSTOM_DIMS.map((d) => d.key).join('・')}`, missing.length ? 'GA4の管理 → カスタム定義 → カスタムディメンションを作成(範囲はイベント)。登録した日から先の分だけ内訳が出る(docs/analytics.md 2-3)' : '');
    }
  }

  // 3. Search Console
  if (!keyOk) add('gsc', 'Search Console', null, '鍵が使えないため未確認');
  else {
    try {
      const t = await googleToken(env, 'https://www.googleapis.com/auth/webmasters.readonly');
      const res = await fetch('https://www.googleapis.com/webmasters/v3/sites', { headers: { authorization: `Bearer ${t}` } });
      if (!res.ok) {
        const x = explainGoogle(res.status, await readError(res), 'Search Console');
        add('gsc', 'Search Console', false, x.detail, x.fix);
      } else {
        const sites = (await res.json()).siteEntry ?? [];
        const hit = sites.find((s) => s.siteUrl === gscSite(env));
        const usable = hit && hit.permissionLevel !== 'siteUnverifiedUser';
        add(
          'gsc',
          'Search Console',
          !!usable,
          usable ? `${hit.siteUrl}(${hit.permissionLevel})を読めます` : sites.length ? `${gscSite(env)} に権限がありません。このサービスアカウントが見られるのは ${sites.map((s) => s.siteUrl).join(' / ')}` : `サービスアカウントがどのプロパティにも追加されていません`,
          usable ? '' : sites.some((s) => /yamato-outdoor/.test(s.siteUrl)) ? `GSC_SITE_URL を ${sites.find((s) => /yamato-outdoor/.test(s.siteUrl)).siteUrl} にする` : `${SETUP}の6でサービスアカウントをユーザーに追加する`,
        );
      }
    } catch (e) {
      add('gsc', 'Search Console', false, String(e instanceof Error ? e.message : e));
    }
  }

  // 4. そのほか
  add('psi', 'PageSpeed InsightsのAPIキー', !!env.PSI_API_KEY, env.PSI_API_KEY ? '入っています' : '無い(共有の上限で失敗しやすい)', env.PSI_API_KEY ? '' : `${SETUP}の4`);
  add('bing', 'Bing Webmaster', !!env.BING_API_KEY, env.BING_API_KEY ? '入っています(ChatGPTの検索はBingの索引を使うので、LLMOの先行指標)' : '無い', env.BING_API_KEY ? '' : 'console/SETUP.md 手順8');
  if (env.NOTION_TOKEN) add('notion', '使っていない鍵', false, 'NOTION_TOKEN がコンソールに残っています(Notionは12/1から使わない。しかも種類が「テキスト」で画面に丸見え)', 'Cloudflareのコンソールの変数から NOTION_TOKEN を消し、Notionの設定でそのトークン(インテグレーション)を無効にする');

  const last = await getMeta(env, 'last_sync').catch(() => null);
  if (last) {
    const bad = Object.entries(last.result ?? {}).filter(([, r]) => !r.ok && !r.skipped);
    add('sync', '毎朝の取り込み', bad.length === 0, `${new Date(last.at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}(${last.trigger}・${last.from}〜${last.to})${bad.length ? ` 失敗:${bad.map(([k, r]) => `${k} ${r.error}`).join(' / ')}` : ' 成功'}`);
  } else add('sync', '毎朝の取り込み', null, 'まだ1回も動いていません(毎朝6:15に自動。画面の「いま取り込む」でも動く)');

  const health = { at: new Date().toISOString(), checks };
  await setMeta(env, 'health', health).catch(() => {});
  return health;
}

/* ---------- 画面用の集計 ---------- */

const sum = (rows, metric, from, to, filter = () => true) =>
  rows.filter((r) => r.metric === metric && r.date >= from && r.date <= to && filter(r)).reduce((t, r) => t + r.value, 0);

/**
 * 期間(終わりの日から days 日)と、その前の同じ長さの期間を集計して返す。
 * @param {{ days?: number, end?: string }} o
 */
export async function queryBi(env, { days = 28, end } = {}) {
  await ensureSchema(env);
  const n = Math.min(Math.max(Number(days) || 28, 7), 120);
  const to = isDate(end) ? end : addDays(ymd(), -1);
  const from = addDays(to, -(n - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(n - 1));

  const { results: rows } = await env.DB.prepare('SELECT date, source, metric, dim, value FROM bi_daily WHERE date BETWEEN ? AND ?').bind(prevFrom, to).all();
  const src = (s) => rows.filter((r) => r.source === s);
  const ga = src('ga4');
  const gs = src('gsc');
  const bg = src('bing');

  // 日別の推移(期間の分だけ)
  const dates = [];
  for (let d = prevFrom; d <= to; d = addDays(d, 1)) dates.push(d);
  const series = {};
  const SERIES = { ga4: ['users', 'new_users', 'sessions', 'pv', 'engaged_sessions'], gsc: ['clicks', 'impressions'], bing: ['clicks', 'impressions'] };
  for (const [s, metrics] of Object.entries(SERIES)) {
    for (const m of metrics) {
      const map = new Map(rows.filter((r) => r.source === s && r.metric === m && r.dim === '').map((r) => [r.date, r.value]));
      series[`${s}.${m}`] = dates.map((d) => (map.has(d) ? map.get(d) : null));
    }
  }
  const aiByDate = new Map();
  for (const r of ga) if (r.metric === 'ai_source_sessions') aiByDate.set(r.date, (aiByDate.get(r.date) ?? 0) + r.value);
  series['ga4.ai_sessions'] = dates.map((d) => (ga.some((r) => r.date === d && r.metric === 'sessions') ? (aiByDate.get(d) ?? 0) : null));

  const at = (rowsOf, metric, date) => rowsOf.find((r) => r.metric === metric && r.dim === '' && r.date === date)?.value ?? null;
  const period = (f, t) => {
    const g = (m, filter) => sum(ga, m, f, t, filter ?? ((r) => r.dim === ''));
    const sessions = g('sessions');
    const s = (m) => sum(gs, m, f, t, (r) => r.dim === '');
    const imp = s('impressions');
    const nvr = (k) => sum(ga, 'nvr_users', f, t, (r) => r.dim === k);
    const regionAll = sum(ga, 'region_users', f, t, () => true);
    const kansai = sum(ga, 'region_users', f, t, (r) => r.dim.startsWith('Japan/') && KANSAI.includes(r.dim.slice(6)));
    const mobile = sum(ga, 'device_users', f, t, (r) => r.dim === 'mobile');
    const deviceAll = sum(ga, 'device_users', f, t, () => true);
    const hasGa = ga.some((r) => r.date >= f && r.date <= t && r.metric === 'sessions');
    const hasGsc = gs.some((r) => r.date >= f && r.date <= t && r.metric === 'impressions');
    return {
      hasGa,
      hasGsc,
      users: n <= 7 ? at(ga, 'users_7d', t) : at(ga, 'users_28d', t),
      usersWindow: n <= 7 ? 7 : 28,
      newUsers: g('new_users'),
      sessions,
      engagedSessions: g('engaged_sessions'),
      pv: g('pv'),
      engagementSec: g('engagement_sec'),
      userDays: g('users'),
      organicSessions: sum(ga, 'channel_sessions', f, t, (r) => r.dim === 'Organic Search'),
      directSessions: sum(ga, 'channel_sessions', f, t, (r) => r.dim === 'Direct'),
      aiSessions: sum(ga, 'ai_source_sessions', f, t, () => true),
      articlePv: g('article_pv'),
      articleReads: g('article_reads'),
      articleRelated: g('article_related'),
      articleToc: g('article_toc'),
      returningUsers: nvr('returning'),
      newVsReturningUsers: nvr('new') + nvr('returning'),
      kansaiShare: regionAll ? kansai / regionAll : null,
      mobileShare: deviceAll ? mobile / deviceAll : null,
      cvClicks: sum(ga, 'event', f, t, (r) => r.dim === 'cv_click'),
      outboundClicks: sum(ga, 'event', f, t, (r) => r.dim === 'click_outbound'),
      affiliateClicks: sum(ga, 'outbound', f, t, (r) => !['', 'none', '(not set)'].includes(r.dim.split('|')[1] ?? '')),
      // SUZURIへの送客:記事末のCV枠(cv_id=shop)と、本文・ヘッダーからの suzuri.jp への外部リンク
      shopClicks: sum(ga, 'cv', f, t, (r) => r.dim.split('|')[0] === 'shop') + sum(ga, 'outbound', f, t, (r) => /(^|\.)suzuri\.jp$/.test(r.dim.split('|')[0])),
      softCv: sum(ga, 'cv', f, t, (r) => r.dim.split('|')[1] === 'soft'),
      shares: sum(ga, 'event', f, t, (r) => r.dim === 'share'),
      clicks: s('clicks'),
      impressions: imp,
      position: imp ? s('pos_x_imp') / imp : null,
      brandClicks: s('brand_clicks'),
      brandImpressions: s('brand_impressions'),
      bingClicks: sum(bg, 'clicks', f, t),
      bingImpressions: sum(bg, 'impressions', f, t),
    };
  };

  const breakdown = (metric, f = from, t = to) => {
    const m = new Map();
    for (const r of ga) if (r.metric === metric && r.date >= f && r.date <= t) m.set(r.dim, (m.get(r.dim) ?? 0) + r.value);
    return m;
  };
  const withPrev = (metric, limit = 20) => {
    const cur = breakdown(metric);
    const prev = breakdown(metric, prevFrom, prevTo);
    return [...new Set([...cur.keys(), ...prev.keys()])]
      .map((dim) => ({ dim, cur: cur.get(dim) ?? 0, prev: prev.get(dim) ?? 0 }))
      .sort((a, b) => b.cur - a.cur || b.prev - a.prev)
      .slice(0, limit);
  };

  // ページ別(GA4)とSearch Consoleのページ別をパスで突き合わせる
  const { results: pageRows } = await env.DB.prepare(
    `SELECT path, SUM(pv) pv, SUM(users) users, SUM(engaged_sec) engaged_sec, SUM(reads) reads, SUM(related) related, SUM(toc) toc, SUM(cv) cv, SUM(outbound) outbound, SUM(share) share
     FROM bi_pages WHERE date BETWEEN ? AND ? GROUP BY path ORDER BY pv DESC LIMIT 60`,
  ).bind(from, to).all();
  const { results: searchRows } = await env.DB.prepare(
    `SELECT kind, key, SUM(clicks) clicks, SUM(impressions) impressions, SUM(position * impressions) pos_x_imp, MIN(date) first_seen
     FROM bi_search WHERE date BETWEEN ? AND ? GROUP BY kind, key`,
  ).bind(from, to).all();
  const { results: prevQueries } = await env.DB.prepare(
    `SELECT COUNT(DISTINCT key) n FROM bi_search WHERE kind = 'query' AND date BETWEEN ? AND ?`,
  ).bind(prevFrom, prevTo).all();
  const gscPages = new Map(searchRows.filter((r) => r.kind === 'page').map((r) => [r.key, r]));
  const pos = (r) => (r.impressions ? Math.round((r.pos_x_imp / r.impressions) * 10) / 10 : null);
  const pages = pageRows.map((p) => {
    const g = gscPages.get(p.path);
    gscPages.delete(p.path);
    return { ...p, article: ARTICLE_PATH.test(p.path), gscClicks: g?.clicks ?? 0, gscImpressions: g?.impressions ?? 0, gscPosition: g ? pos(g) : null };
  });
  // 検索には出ているがGA4で見られていないページも足す(インデックスはされている)
  for (const g of gscPages.values())
    pages.push({ path: g.key, pv: 0, users: 0, engaged_sec: 0, reads: 0, related: 0, toc: 0, cv: 0, outbound: 0, share: 0, article: ARTICLE_PATH.test(g.key), gscClicks: g.clicks, gscImpressions: g.impressions, gscPosition: pos(g) });

  const queries = searchRows
    .filter((r) => r.kind === 'query')
    .map((r) => ({ query: r.key, clicks: r.clicks, impressions: r.impressions, position: pos(r), brand: BRAND.test(r.key), firstSeen: r.first_seen }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);

  const coverage = await env.DB.prepare(`SELECT source, MIN(date) min, MAX(date) max, COUNT(DISTINCT date) days FROM bi_daily GROUP BY source`).all();
  const psi = await env.DB.prepare(`SELECT date, metric, dim, value FROM bi_daily WHERE source = 'psi' ORDER BY date DESC LIMIT 8`).all();

  return {
    range: { from, to, prevFrom, prevTo, days: n, today: ymd() },
    dates,
    series,
    cur: period(from, to),
    prev: period(prevFrom, prevTo),
    channels: withPrev('channel_sessions'),
    aiSources: withPrev('ai_source_sessions'),
    sources: withPrev('source_sessions', 15),
    regions: withPrev('region_users', 12),
    devices: withPrev('device_users'),
    cv: withPrev('cv'),
    outbound: withPrev('outbound', 15),
    pages,
    queries: queries.slice(0, 100),
    queryStats: {
      count: queries.length,
      prevCount: prevQueries?.[0]?.n ?? 0,
      top3: queries.filter((q) => q.position != null && q.position <= 3).length,
      top10: queries.filter((q) => q.position != null && q.position <= 10).length,
      striking: queries.filter((q) => q.position != null && q.position > 10 && q.position <= 20).length,
      brand: queries.filter((q) => q.brand).length,
    },
    coverage: coverage.results,
    psi: psi.results,
    customDims: (await getMeta(env, 'ga4_custom_dims'))?.list ?? null,
    lastSync: await getMeta(env, 'last_sync'),
    health: await getMeta(env, 'health'),
  };
}
