/**
 * サーバー側(Pages Functions)のテスト。外部APIは fetch を差し替えて模擬する。
 *   npm test
 * Accessの検証(署名・メール・期限・発行元)と、各連携の応答の読み取りを確かめる。
 */
import { verifyAccess } from '../server/access.js';
import { CONNECTORS } from '../server/connectors.js';
import { handleApi } from '../server/api.js';
import { checkArticle, AFFILIATE_HOSTS } from '../server/proofread.js';
import { decide, listApprovals } from '../server/db.js';
import { DatabaseSync } from 'node:sqlite';
import { putDraft } from '../server/cms.js';
import assert from 'node:assert/strict';

const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' };
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const sign = async (payload, kid = 'k1') => {
  const u = `${b64({ alg: 'RS256', kid })}.${b64(payload)}`;
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(u));
  return `${u}.${Buffer.from(s).toString('base64url')}`;
};
let routes = {};
globalThis.fetch = async (url, init) => {
  const u = String(url);
  for (const [k, v] of Object.entries(routes)) if (u.includes(k)) return typeof v === 'function' ? v(u, init) : Response.json(v);
  throw new Error('unexpected fetch ' + u);
};
routes['/cdn-cgi/access/certs'] = { keys: [jwk] };
const env = { CF_ACCESS_TEAM_DOMAIN: 'aoi.cloudflareaccess.com', ALLOWED_EMAILS: 'ceo@example.com, other@example.jp' };
const req = (t) => new Request('https://basecamp.pages.dev/api/x', { headers: t ? { 'Cf-Access-Jwt-Assertion': t } : {} });
const exp = Math.floor(Date.now() / 1000) + 600;
const good = { iss: 'https://aoi.cloudflareaccess.com', email: 'CEO@example.com', exp };
assert.equal((await verifyAccess(req(await sign(good)), env)).ok, true);
assert.equal((await verifyAccess(req(await sign({ ...good, email: 'evil@x.com' })), env)).status, 403);
assert.equal((await verifyAccess(req(await sign({ ...good, exp: 1 })), env)).ok, false);
assert.equal((await verifyAccess(req(await sign({ ...good, iss: 'https://evil.cloudflareaccess.com' })), env)).ok, false);
const t = await sign(good); assert.equal((await verifyAccess(req(t.slice(0, -4) + 'AAAA'), env)).ok, false);
assert.equal((await verifyAccess(req(''), env)).status, 401);
assert.equal((await verifyAccess(req(t), {})).status, 503);
// Cookie でも通る
const cookieReq = new Request('https://basecamp.pages.dev/api/x', { headers: { Cookie: `a=1; CF_Authorization=${t}` } });
assert.equal((await verifyAccess(cookieReq, env)).ok, true);
console.log('access: OK');

// --- GA4 ---
routes = {
  'oauth2.googleapis.com/token': { access_token: 'tok', expires_in: 3600 },
  ':batchRunReports': { reports: [
    { rows: [{ metricValues: [{ value: '48' }, { value: '20' }, { value: '17' }] }] },
    { rows: [{ dimensionValues: [{ value: 'Organic Search' }], metricValues: [{ value: '11' }] }, { dimensionValues: [{ value: 'Direct' }], metricValues: [{ value: '9' }] }] },
    { rows: [{ dimensionValues: [{ value: 'cv_click' }], metricValues: [{ value: '3' }] }, { dimensionValues: [{ value: 'article_read' }], metricValues: [{ value: '5' }] }] },
    { rows: [{ dimensionValues: [{ value: 'サロモンの登山靴' }], metricValues: [{ value: '20' }] }] },
  ] },
  ':runReport': () => new Response(JSON.stringify({ error: { message: 'Field customEvent:cv_stage is not a valid dimension' } }), { status: 400 }),
};
const { generateKeyPairSync } = await import('node:crypto');
const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const genv = { GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'a@b.iam.gserviceaccount.com', private_key: pem }), GA4_PROPERTY_ID: 'properties/123' };
const g = await CONNECTORS.ga4.run(genv);
assert.deepEqual([g.pv, g.sessions, g.organicShare, g.softCv, g.articleReads], [48, 20, 55, 3, 5]);
assert.ok(g.note.includes('cv_stage'));
routes[':runReport'] = { rows: [{ dimensionValues: [{ value: 'soft' }], metricValues: [{ value: '2' }] }, { dimensionValues: [{ value: 'hard' }], metricValues: [{ value: '1' }] }] };
const g2 = await CONNECTORS.ga4.run(genv);
assert.equal(g2.softCv, 2); assert.equal(g2.note, '');
console.log('ga4:', JSON.stringify(g2));

// --- GSC ---
routes['searchAnalytics/query'] = (u) => { assert.ok(u.includes(encodeURIComponent('sc-domain:yamato-outdoor.com'))); return Response.json({ rows: [
  { keys: ['サロモン 登山靴'], clicks: 4, impressions: 120, position: 6.2 },
  { keys: ['ナイトハイク 装備'], clicks: 1, impressions: 80, position: 11.4 },
  { keys: ['登山靴 防水'], clicks: 0, impressions: 30, position: 9.9 },
] }); };
const s = await CONNECTORS.gsc.run(genv);
assert.deepEqual([s.clicks, s.impressions, s.top10, s.queries], [5, 230, 2, 3]);
console.log('gsc:', JSON.stringify(s));

// --- PSI(実ユーザー値あり / なし)---
routes['runPagespeed'] = { loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2140 }, INTERACTION_TO_NEXT_PAINT: { percentile: 130 }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 3 } } }, lighthouseResult: { categories: { performance: { score: 0.91 } } } };
const p1 = await CONNECTORS.psi.run({});
assert.deepEqual([p1.source, p1.lcp, p1.inp, p1.cls, p1.score], ['field-url', 2.1, 130, 0.03, 91]);
routes['runPagespeed'] = { loadingExperience: {}, lighthouseResult: { categories: { performance: { score: 0.88 } }, audits: { 'largest-contentful-paint': { numericValue: 1876 }, 'cumulative-layout-shift': { numericValue: 0.01 } } } };
const p2 = await CONNECTORS.psi.run({ PSI_API_KEY: 'k' });
assert.deepEqual([p2.source, p2.lcp, p2.inp], ['lab', 1.9, null]);
console.log('psi: OK');

// --- microCMS ---
const now = new Date().toISOString();
routes['microcms.io'] = (u, init) => { assert.equal(init.headers['X-MICROCMS-API-KEY'], 'key'); return Response.json({ totalCount: 12, contents: [
  { id: 'a', title: '今日公開', publishedAt: now, revisedAt: now }, { id: 'b', title: '昔の記事', publishedAt: '2026-01-01T00:00:00Z', revisedAt: '2026-01-02T00:00:00Z' } ] }); };
const m = await CONNECTORS.microcms.run({ MICROCMS_SERVICE_DOMAIN: 'yamato', MICROCMS_API_KEY: 'key' });
assert.deepEqual([m.total, m.publishedToday, m.publishedUpdatedToday], [12, 1, 1]);
console.log('microcms: OK');

// --- GitHub ---
routes['/commits/main/check-runs'] = { check_runs: [{ name: 'Cloudflare Pages', status: 'completed', conclusion: 'success', app: { slug: 'cloudflare-workers-and-pages' } }, { name: 'Cloudflare Pages', status: 'completed', conclusion: 'failure', app: { slug: 'cloudflare-workers-and-pages' } }] };
routes['/commits/main'] = { sha: 'abcdef1234', commit: { message: 'テスト\n詳細', committer: { date: now } } };
const gh = await CONNECTORS.github.run({});
assert.deepEqual([gh.state, gh.sha, gh.message], ['failed', 'abcdef1', 'テスト']);
console.log('github: OK');

// --- Clarity ---
const fakeKV = () => { const m = new Map(); return { m, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } }; };
await assert.rejects(() => CONNECTORS.clarity.run({ CLARITY_API_TOKEN: 't' }), /KV/);
let clarityCalls = 0;
routes['clarity.ms'] = (u, init) => {
  clarityCalls++;
  assert.equal(init.headers.authorization, 'Bearer t');
  return Response.json([
    { metricName: 'Traffic', information: [{ totalSessionCount: '42', totalBotSessionCount: '3', distantUserCount: '30', PagesPerSessionPercentage: 1.8 }] },
    { metricName: 'DeadClickCount', information: [{ sessionsCount: '42', sessionsWithMetricPercentage: 7.14 }] },
    { metricName: 'RageClickCount', information: [{ sessionsWithMetricPercentage: 2.38 }] },
    { metricName: 'ScrollDepth', information: [{ averageScrollDepth: 61.5 }] },
    { metricName: 'EngagementTime', information: [{ totalTime: '120', activeTime: '45' }] },
  ]);
};
const cl = await CONNECTORS.clarity.run({ CLARITY_API_TOKEN: 't', BASECAMP_CACHE: fakeKV() });
assert.deepEqual([cl.sessions, cl.users, cl.deadClickRate, cl.rageClickRate, cl.scrollDepth, cl.activeTime, cl.quickbackRate], [42, 30, 7.14, 2.38, 61.5, 45, null]);
routes['clarity.ms'] = () => new Response('', { status: 429 });
await assert.rejects(() => CONNECTORS.clarity.run({ CLARITY_API_TOKEN: 't', BASECAMP_CACHE: fakeKV() }), /上限/);
console.log('clarity: OK');

// --- Bing ---
const d = (daysAgo) => `/Date(${Date.now() - daysAgo * 86400000}-0700)/`;
routes['GetRankAndTrafficStats'] = { d: [{ Date: d(1), Clicks: 3, Impressions: 50 }, { Date: d(2), Clicks: 1, Impressions: 20 }, { Date: d(30), Clicks: 9, Impressions: 900 }] };
routes['GetQueryStats'] = { d: [
  { Query: 'サロモン 登山靴', Clicks: 2, Impressions: 30, AvgImpressionPosition: 7.4, Date: d(3) },
  { Query: 'サロモン 登山靴', Clicks: 1, Impressions: 10, AvgImpressionPosition: 6.9, Date: d(10) },
  { Query: 'ナイトハイク', Clicks: 0, Impressions: 25, AvgImpressionPosition: 14.2, Date: d(3) },
] };
const bg = await CONNECTORS.bing.run({ BING_API_KEY: 'k' });
assert.deepEqual([bg.clicks, bg.impressions, bg.topQueries[0].query, bg.topQueries[0].clicks, bg.topQueries.length], [4, 70, 'サロモン 登山靴', 3, 2]);
routes['GetRankAndTrafficStats'] = () => Response.json({ ErrorCode: 3, Message: 'ERROR!!! InvalidApiKey' }, { status: 400 });
await assert.rejects(() => CONNECTORS.bing.run({ BING_API_KEY: 'bad' }), /InvalidApiKey.*APIキー/);
console.log('bing: OK');

// --- API(KVキャッシュ・Clarityは「取り直す」でもキャッシュ)---
routes['clarity.ms'] = () => { clarityCalls++; return Response.json([{ metricName: 'Traffic', information: [{ totalSessionCount: '5' }] }]); };
const kv = fakeKV();
const apiEnv = { LOCAL_DEV_SKIP_ACCESS: '1', CLARITY_API_TOKEN: 't', BASECAMP_CACHE: kv };
const pending = [];
const call = async (path) => (await handleApi(new Request('http://localhost' + path), apiEnv, (p) => pending.push(p))).json();
clarityCalls = 0;
const r1 = await call('/api/connectors/clarity'); await Promise.all(pending);
const r2 = await call('/api/connectors/clarity?fresh=1'); await Promise.all(pending);
assert.equal(r1.data.sessions, 5); assert.equal(r2.data.sessions, 5); assert.equal(clarityCalls, 1);
assert.ok(kv.m.has('connectors:clarity'));
const st = await call('/api/connectors');
assert.equal(st.connectors.find((c) => c.id === 'clarity').configured, true);
assert.equal(st.connectors.find((c) => c.id === 'bing').configured, false);
console.log('api cache: OK');
// --- 校閲チェック ---
const art = checkArticle({
  id: 'a', slug: 'test', title: '最強の登山靴7選', description: '登山靴について解説します。', tags: ['登山靴'],
  category: { slug: 'boots', genre: ['mountain-climbing'] },
  contentHtml: '<h2>選び方!</h2><p>ここを理解して選べば、ここを理解して選べば分かる。バックパックは軽いほうが良いと思う。疲れにくいと思う。歩きやすいと思う。</p><p>今日は晴れでした。気温は低いです。風が強いです。</p><img src="x.webp"><p>「サロモンは登山靴ですか？」が表示される。<a href="https://hb.afl.rakuten.co.jp/x">楽天</a></p>',
});
const bad = Object.fromEntries(art.checks.map((c) => [c.key, c.ok]));
assert.deepEqual(
  ['title', 'description', 'banned', 'yure', 'hiraku', 'ending', 'keitai', 'repeat', 'headings', 'alt', 'pr', 'internal', 'tags'].map((k) => bad[k]),
  Array(13).fill(false),
);
assert.equal(bad.marks, true, '「」の中の?は数えない(見出しの!は見出しのチェックで拾う)');
assert.equal(art.url, 'https://yamato-outdoor.com/mountain-climbing/boots/test/');
assert.ok(art.checks.find((c) => c.key === 'repeat').findings[0].includes('ここを理解して選べば'));
const okArt = checkArticle({ id: 'b', title: 'あ'.repeat(32), description: 'い'.repeat(100), tags: ['a', 'b', 'c'], contentHtml: '<p class="pr-notice">広告</p>' + ['一', '二', '三', '四'].map((x) => `<h2>${x}</h2><p>理由と結果をつないで、ひとつの考えを1文で書いた文です。<a href="/a/">内部</a></p>`).join('') });
assert.deepEqual(okArt.checks.filter((c) => !c.ok).map((c) => c.key), []);
// 校閲チェックのASP一覧が、公開サイト(src/lib/affiliate.ts)とずれていないか
{
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../src/lib/affiliate.ts', import.meta.url), 'utf8');
  const siteHosts = [...src.matchAll(/hosts:\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
  assert.ok(siteHosts.length > 0);
  assert.deepEqual([...AFFILIATE_HOSTS].sort(), [...siteHosts].sort(), 'console/server/proofread.js の AFFILIATE_HOSTS を src/lib/affiliate.ts に合わせる');
}
console.log('proofread: OK');

// --- 承認トレイ(D1)---
// D1 と同じ呼び方(prepare → bind → all / first / run)をする、メモリ上のSQLite
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => (db.prepare(sql).run(...args), { success: true }),
  });
  return { prepare: (sql) => stmt(sql), _db: db };
}
const PAGE = '0123456789abcdef0123456789abcdef';
const nenv = { DB: fakeD1() };
await listApprovals(nenv); // 表が自動で作られる
nenv.DB._db.prepare('INSERT INTO approvals (id, created_at, title, state, from_dept, type, basis, detail, history) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
  PAGE, now, 'サロモンのリライト', '承認待ち', 'editorial', 'リライト', '重複を検出\n語尾',
  JSON.stringify({ diffs: [{ where: '見出し', before: '前', after: '後' }], preview: { contentId: 'salomon', draftKey: 'k1' } }),
  JSON.stringify([{ by: 'agent', title: '対応(2026-10-13 10:00)初回', lines: ['自動チェックから作成'] }]),
);
const items = await listApprovals(nenv);
assert.equal(items.length, 1);
assert.deepEqual([items[0].id, items[0].title, items[0].state, items[0].from, items[0].basis.length, items[0].round], [PAGE, 'サロモンのリライト', '承認待ち', 'editorial', 2, 0]);
assert.equal(items[0].detail.diffs[0].after, '後');
assert.equal(items[0].history[0].lines[0], '自動チェックから作成');
const dr = await decide(nenv, PAGE, { action: 'revise', size: '大きな修正', note: '常体に', comments: [{ where: '見出し', text: '短く' }] }, new Date('2026-10-13T12:00:00Z'));
assert.deepEqual([dr.state, dr.round], ['修正依頼', 1]);
const row = nenv.DB._db.prepare('SELECT * FROM approvals WHERE id = ?').get(PAGE);
assert.equal(row.state, '修正依頼');
assert.equal(row.size, '大きな修正');
assert.equal(row.instruction, '常体に\n「見出し」短く');
const hist = JSON.parse(row.history);
assert.equal(hist[1].title, 'CEOの判断(2026-10-13 21:00)修正依頼(大きな修正・1回目)');
assert.equal(hist[1].lines[1], '「見出し」:短く');
await assert.rejects(() => decide(nenv, PAGE, { action: 'revise' }), /指示/);
await assert.rejects(() => decide(nenv, PAGE, { action: 'delete' }), /種類/);
await assert.rejects(() => decide(nenv, 'ffffffffffffffffffffffffffffffff', { action: 'approve' }), /承認トレイの依頼ではありません/);
// API:書き込みは X-BaseCamp ヘッダーと同じオリジンのときだけ
const napi = { ...nenv, LOCAL_DEV_SKIP_ACCESS: '1' };
const post = (h) => handleApi(new Request(`http://localhost/api/approvals/${PAGE}`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ action: 'approve' }) }), napi, () => {});
assert.equal((await post({})).status, 403);
assert.equal((await post({ 'X-BaseCamp': '1', Origin: 'https://evil.example' })).status, 403);
assert.equal((await post({ 'X-BaseCamp': '1', Origin: 'http://localhost' })).status, 200);
const lst = await (await handleApi(new Request('http://localhost/api/approvals?bodies=0'), napi, () => {})).json();
assert.equal(lst.items[0].detail, undefined);
const none = await (await handleApi(new Request('http://localhost/api/approvals'), { LOCAL_DEV_SKIP_ACCESS: '1' }, () => {})).json();
assert.deepEqual([none.configured, none.missing], [false, ['DB(D1のバインディング)']]);
// Accessを通っていなければ、読み書きとも閉じる
assert.equal((await handleApi(new Request('https://basecamp.example/api/approvals'), nenv, () => {})).status, 503);
console.log('approvals: OK');
// --- microCMSへの入稿(承認と同時に下書きとして)---
const cenv = { MICROCMS_SERVICE_DOMAIN: 'yamato', MICROCMS_API_KEY: 'read', MICROCMS_WRITE_KEY: 'write' };
const art2 = { title: 'T', slug: 'rokko-layering', description: 'D', category: 'wear', tags: ['六甲山', '冬'], html: '<p>本文</p>', faq: [{ question: 'Q', answer: 'A' }] };
let putBodies = [];
routes = {
  'yamato.microcms.io/api/v1/categories': (u, init) => { assert.equal(init.headers['X-MICROCMS-API-KEY'], 'read'); assert.ok(decodeURIComponent(u).includes('slug[equals]wear')); return Response.json({ contents: [{ id: 'cat-wear' }] }); },
  'yamato.microcms.io/api/v1/articles/rokko-layering?status=draft': (u, init) => {
    assert.equal(init.method, 'PUT'); assert.equal(init.headers['X-MICROCMS-API-KEY'], 'write');
    const b = JSON.parse(init.body); putBodies.push(b);
    return b.tags ? new Response('bad tags', { status: 400 }) : Response.json({ id: 'rokko-layering' });
  },
};
const pd = await putDraft(cenv, art2);
assert.equal(pd.editUrl, 'https://yamato.microcms.io/apis/articles/rokko-layering');
assert.deepEqual([putBodies[0].category, putBodies[0].tags, putBodies[0].contentHtml], ['cat-wear', '六甲山, 冬', '<p>本文</p>']);
assert.equal(putBodies[1].tags, undefined);
assert.ok(pd.dropped.some((x) => x.includes('タグ')) && pd.dropped.some((x) => x.includes('FAQ')));
await assert.rejects(() => putDraft({ MICROCMS_SERVICE_DOMAIN: 'yamato' }, art2), /MICROCMS_WRITE_KEY/);
await assert.rejects(() => putDraft(cenv, { ...art2, slug: '../x' }), /スラッグ/);
console.log('cms: OK');

// --- BI(server/bi.js):取り込み → D1 → 集計 / 健康診断 ---
{
  const { syncRange, queryBi, diagnose, isAiSource, explainGoogle } = await import('../server/bi.js');
  assert.equal(isAiSource('chatgpt.com'), true);
  assert.equal(isAiSource('www.perplexity.ai'), true);
  assert.equal(isAiSource('google'), false);
  assert.match(explainGoogle(400, 'invalid_grant: Invalid JWT Signature.', '認証').cause, /鍵が無効/);
  assert.match(explainGoogle(403, 'User does not have sufficient permissions for this property.', 'GA4').cause, /権限/);
  assert.match(explainGoogle(403, 'Google Analytics Data API has not been used in project 1 before or it is disabled', 'GA4').cause, /APIが無効/);

  const benv = { DB: fakeD1(), GOOGLE_SERVICE_ACCOUNT_JSON: genv.GOOGLE_SERVICE_ACCOUNT_JSON, GA4_PROPERTY_ID: '123', BING_API_KEY: 'b' };
  benv.DB.batch = async (stmts) => { for (const x of stmts) await x.run(); };
  const row = (dims, mets) => ({ dimensionValues: dims.map((value) => ({ value })), metricValues: mets.map((v) => ({ value: String(v) })) });
  let gaBatch = 0;
  routes = {
    'oauth2.googleapis.com/token': { access_token: 'tok', expires_in: 3600 },
    '/metadata': { dimensions: [{ apiName: 'date' }, { apiName: 'customEvent:cv_id' }, { apiName: 'customEvent:cv_stage' }, { apiName: 'customEvent:link_domain' }, { apiName: 'customEvent:affiliate_network' }] },
    ':batchRunReports': () => {
      gaBatch++;
      if (gaBatch % 2 === 1)
        return Response.json({ reports: [
          { rows: [row(['20261201'], [10, 6, 12, 8, 30, 600, 40, 90]), row(['20261202'], [20, 10, 22, 15, 50, 1200, 45, 95])] },
          { rows: [row(['20261201', 'Organic Search'], [7]), row(['20261202', 'Organic Search'], [12]), row(['20261202', 'Referral'], [3])] },
          { rows: [row(['20261202', 'chatgpt.com'], [2]), row(['20261202', 'google'], [12])] },
          { rows: [row(['20261202', 'new'], [10]), row(['20261202', 'returning'], [5])] },
          { rows: [row(['20261202', 'Japan', 'Osaka'], [6]), row(['20261202', 'Japan', 'Tokyo'], [4])] },
        ] });
      return Response.json({ reports: [
        { rows: [row(['20261202', 'mobile'], [8]), row(['20261202', 'desktop'], [2])] },
        { rows: [
          row(['20261202', '/mountain-climbing/gear/salomon-hiking-shoes/', 'page_view'], [40]),
          row(['20261202', '/mountain-climbing/gear/salomon-hiking-shoes/', 'article_read'], [10]),
          row(['20261202', '/mountain-climbing/gear/salomon-hiking-shoes/', 'related_click'], [4]),
          row(['20261202', '/', 'page_view'], [10]),
        ] },
        { rows: [row(['20261202', '/mountain-climbing/gear/salomon-hiking-shoes/'], [15, 900])] },
        { rows: [row(['20261202', 'shop', 'hard'], [2]), row(['20261202', 'line', 'soft'], [1])] },
        { rows: [row(['20261202', 'suzuri.jp', 'none'], [1]), row(['20261202', 'px.a8.net', 'a8'], [3])] },
      ] });
    },
    'searchAnalytics/query': (u, init) => {
      const dims = JSON.parse(init.body).dimensions;
      if (dims.length === 1) return Response.json({ rows: [{ keys: ['2026-12-02'], clicks: 3, impressions: 100, position: 12 }] });
      if (dims[1] === 'query') return Response.json({ rows: [
        { keys: ['2026-12-02', 'サロモン 登山靴'], clicks: 2, impressions: 60, position: 8 },
        { keys: ['2026-12-02', 'yamato outdoor'], clicks: 1, impressions: 2, position: 1 },
        { keys: ['2026-12-02', '登山靴 選び方'], clicks: 0, impressions: 38, position: 15 },
      ] });
      return Response.json({ rows: [{ keys: ['2026-12-02', 'https://yamato-outdoor.com/mountain-climbing/gear/salomon-hiking-shoes/'], clicks: 3, impressions: 100, position: 12 }] });
    },
    'GetRankAndTrafficStats': { d: [{ Date: `/Date(${Date.parse('2026-12-02T03:00:00Z')})/`, Clicks: 1, Impressions: 9 }] },
    'analyticsadmin.googleapis.com': { dataStreams: [{ webStreamData: { defaultUri: 'https://other-site.example', measurementId: 'G-X' } }] },
    'webmasters/v3/sites': { siteEntry: [{ siteUrl: 'https://yamato-outdoor.com/', permissionLevel: 'siteFullUser' }] },
    ':runReport': (u, init) => {
      const body = JSON.parse(init.body);
      // 期間のユニークユーザー(dateRanges に名前を付けて聞く)
      if (body.dateRanges?.[0]?.name) return Response.json({ rows: body.dateRanges.map((r, i) => row([r.name], [i ? 30 : 50])) });
      return Response.json({ rows: [row([], [0])] });
    },
  };
  const s1 = await syncRange(benv, { from: '2026-12-01', to: '2026-12-02' });
  assert.equal(s1.result.ga4.ok, true, JSON.stringify(s1.result.ga4));
  assert.equal(s1.result.gsc.ok, true, JSON.stringify(s1.result.gsc));
  assert.equal(s1.result.bing.ok, true, JSON.stringify(s1.result.bing));
  // 取り直しても重複しない
  await syncRange(benv, { from: '2026-12-01', to: '2026-12-02' });
  const q = await queryBi(benv, { days: 7, end: '2026-12-02' });
  const c = q.cur;
  assert.equal(c.sessions, 34);
  assert.equal(c.pv, 80);
  assert.equal(c.users, 50); // 期間のユニーク(GA4に期間ごとに聞いた値)
  assert.equal(c.usersLabel, '期間のユニーク');
  assert.equal(q.prev.users, 30);
  assert.equal(c.newUsers, 16);
  assert.equal(c.organicSessions, 19);
  assert.equal(c.aiSessions, 2);
  assert.equal(c.articlePv, 40);
  assert.equal(c.articleReads, 10);
  assert.equal(c.articleRelated, 4);
  assert.equal(Math.round(c.kansaiShare * 100), 60);
  assert.equal(Math.round(c.mobileShare * 100), 80);
  assert.equal(c.shopClicks, 3); // CV枠のshop 2 + suzuri.jpへのリンク 1
  assert.equal(c.affiliateClicks, 3);
  assert.equal(c.softCv, 1);
  assert.equal(c.clicks, 3);
  assert.equal(c.impressions, 100);
  assert.equal(c.position, 12);
  assert.equal(c.brandClicks, 1);
  assert.equal(c.bingImpressions, 9);
  assert.equal(q.queryStats.count, 3);
  assert.equal(q.queryStats.striking, 1);
  assert.equal(q.queryStats.brand, 1);
  assert.equal(q.aiSources[0].dim, 'chatgpt.com');
  const art = q.pages.find((p) => p.path === '/mountain-climbing/gear/salomon-hiking-shoes/');
  assert.equal(art.pv, 40);
  assert.equal(art.gscImpressions, 100);
  assert.equal(art.article, true);
  assert.equal(q.series['ga4.sessions'].cur.length, 7);
  assert.equal(q.series['ga4.sessions'].prev.length, 7);
  assert.equal(q.series['ga4.sessions'].cur.at(-1), 22);
  assert.equal(q.series['ga4.sessions'].cur[0], null); // 取り込んでいない日は null(0ではない)
  assert.deepEqual([q.range.prevFrom, q.range.prevTo], ['2026-11-19', '2026-11-25']);
  assert.equal(q.prev.hasGa, false); // 比較の期間は取り込んでいない → 画面は「比較データなし」
  assert.equal(q.queries.find((x) => x.query === '登山靴 選び方').prev.impressions, 0);

  // GA4に聞けないとき(鍵なし)は、取り込み済みの7日アクティブで代える
  const q7 = await queryBi({ ...benv, GOOGLE_SERVICE_ACCOUNT_JSON: '' }, { days: 7, end: '2026-12-02' });
  assert.equal(q7.cur.users, 45);
  assert.equal(q7.cur.usersLabel, '7日');

  // カスタム期間・比較のしかた
  const qc = await queryBi(benv, { from: '2026-12-01', to: '2026-12-02', compare: 'yoy' });
  assert.equal(qc.range.days, 2);
  assert.deepEqual([qc.range.prevFrom, qc.range.prevTo], ['2025-12-02', '2025-12-03']); // 364日前(曜日をそろえる)
  assert.equal(qc.cur.sessions, 34);
  const qn = await queryBi(benv, { from: '2026-12-01', to: '2026-12-02', compare: 'none' });
  assert.equal(qn.prev, null);
  assert.equal(qn.series['ga4.sessions'].prev, null);
  assert.equal(qn.channels[0].prev, null);
  const qx = await queryBi(benv, { from: '2026-12-01', to: '2026-12-02', compare: 'custom', cmpFrom: '2026-11-01' });
  assert.deepEqual([qx.range.prevFrom, qx.range.prevTo], ['2026-11-01', '2026-11-02']);
  await assert.rejects(() => queryBi(benv, { from: '2026-12-01', to: '2026-12-02', compare: 'custom' }), /開始日/);
  const { resolveRange, MAX_RANGE_DAYS } = await import('../server/bi.js');
  assert.throws(() => resolveRange({ from: '2024-01-01', to: '2026-12-02' }, '2026-12-04'), /16か月/);
  assert.equal(resolveRange({ from: '2025-08-02', to: '2026-12-03' }, '2026-12-04').days <= MAX_RANGE_DAYS, true);
  assert.equal(resolveRange({ from: '2026-12-01', to: '2026-12-09' }, '2026-12-04').to, '2026-12-03'); // 昨日まで
  assert.equal(resolveRange({ days: 9999 }, '2026-12-04').days, MAX_RANGE_DAYS);

  const h = await diagnose(benv);
  const byId = Object.fromEntries(h.checks.map((x) => [x.id, x]));
  assert.equal(byId.key.ok, true);
  assert.equal(byId.ga4_site.ok, false); // 別サイトのプロパティを検知
  assert.equal(byId.ga4_data.ok, false);
  assert.equal(byId.ga4_dims.ok, false); // page_type などが未登録
  assert.equal(byId.ga4_events.ok, null); // PVが少なく判定しない
  assert.equal(byId.gsc.ok, false); // sc-domain に権限なし
  assert.match(byId.gsc.fix, /GSC_SITE_URL/);
  assert.equal(byId.sync.ok, true);

  // 鍵が壊れているとき:取り込みは失敗を記録し、健康診断は直し方を出す
  routes['oauth2.googleapis.com/token'] = () => Response.json({ error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }, { status: 400 });
  const benv2 = { ...benv, GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'z@b.iam.gserviceaccount.com', private_key: pem }) };
  const s2 = await syncRange(benv2, { from: '2026-12-03', to: '2026-12-03', parts: ['ga4'] });
  assert.equal(s2.result.ga4.ok, false);
  assert.match(s2.result.ga4.cause, /鍵が無効/);
  const h2 = await diagnose(benv2);
  assert.equal(h2.checks[0].ok, false);
  assert.match(h2.checks[0].fix, /新しい鍵/);
  await assert.rejects(() => syncRange(benv, { from: '2026-10-01', to: '2026-12-02' }), /31日/);
  // 毎朝の取り込み:直近5日 + 28日ずつ遡る
  routes['oauth2.googleapis.com/token'] = { access_token: 'tok2', expires_in: 3600 };
  routes['pagespeedonline'] = () => new Response('{}', { status: 500 });
  const { dailySync } = await import('../server/bi.js');
  const ds = await dailySync(benv, new Date('2026-12-04T06:15:00+09:00'));
  assert.equal(ds.recent.from, '2026-11-29');
  assert.equal(ds.recent.to, '2026-12-03');
  assert.deepEqual([ds.backfill.from, ds.backfill.to], ['2026-11-01', '2026-11-28']);
  const ds2 = await dailySync(benv, new Date('2026-12-04T06:15:00+09:00'));
  assert.deepEqual([ds2.backfill.from, ds2.backfill.to], ['2026-10-04', '2026-10-31']);
  // GA4もSearch Consoleも0行 = サイトの開設より前。そこで遡るのを終える
  const saved = { ...routes };
  routes[':batchRunReports'] = () => Response.json({ reports: [{}, {}, {}, {}, {}] });
  routes['searchAnalytics/query'] = () => Response.json({});
  const ds3 = await dailySync(benv, new Date('2026-12-04T06:15:00+09:00'));
  assert.deepEqual([ds3.backfill.from, ds3.backfill.to], ['2026-09-06', '2026-10-03']);
  const ds4 = await dailySync(benv, new Date('2026-12-04T06:15:00+09:00'));
  assert.equal(ds4.backfill, null);
  Object.assign(routes, saved);
  console.log('bi: OK');
}
console.log('ALL OK');
