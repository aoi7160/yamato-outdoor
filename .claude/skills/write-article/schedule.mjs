#!/usr/bin/env node
/**
 * microCMSの下書き(予約なし)を、優先順に「毎日の公開枠」へ予約公開で割り当てる。
 * 何度実行してもよい(すでに予約済みの記事・公開済みの記事は動かさず、空いている枠だけを埋める)。
 *
 *   node .claude/skills/write-article/schedule.mjs [--dry] [--slots 7,9,12,18,21] [--order 優先順.txt]
 *
 * 枠は日本時間。既定は 1日5本(7:00/9:00/12:00/18:00/21:00)。今から20分より後の枠から使う。
 * 優先順のファイル(1行1slug)に無い下書きは、最後に作成日順で並べる。2099年の予約(保留)は対象外。
 */
import { readFileSync, existsSync } from 'node:fs';
// このコンテナでは、Node の fetch は環境変数のプロキシを使わない(APIキーがプロキシで付かず Forbidden になる)。
// NODE_USE_ENV_PROXY=1 を付けて自分を起動し直す
if (!process.env.NODE_USE_ENV_PROXY && (process.env.HTTPS_PROXY || process.env.https_proxy)) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['--no-warnings', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(r.status ?? 1);
}


const MGMT = `https://${process.env.MICROCMS_SERVICE_DOMAIN || 'yamato-outdoor'}.microcms-management.io/api/v1`;
const CONTENT = `https://${process.env.MICROCMS_SERVICE_DOMAIN || 'yamato-outdoor'}.microcms.io/api/v1`;
const KEY = { 'X-MICROCMS-API-KEY': 'injected-by-proxy' };
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const slots = (opt('--slots') || '7,9,12,18,21').split(',').map(Number);
const orderFile = opt('--order') || new URL('./schedule-order.txt', import.meta.url).pathname;
const order = existsSync(orderFile) ? readFileSync(orderFile, 'utf8').split('\n').map((s) => s.replace(/#.*/, '').trim()).filter(Boolean) : [];

const list = await (await fetch(`${MGMT}/contents/articles?limit=100`, { headers: KEY })).json();
const taken = new Set();
const free = [];
for (const c of list.contents) {
  const t = c.reservationTime?.publishTime;
  if (t && !t.startsWith('2099')) taken.add(new Date(t).getTime());
  if (c.status.includes('DRAFT') && !c.status.includes('PUBLISH') && !t) free.push(c);
}
// slug を取りに行く(管理APIの一覧には slug が無い)
for (const c of free) {
  await new Promise((r) => setTimeout(r, 400)); // microCMSの回数制限(429)を避ける
  const d = await (await fetch(`${CONTENT}/articles/${c.id}?draftKey=${c.draftKey}&fields=slug,title`, { headers: KEY })).json();
  c.slug = d.slug || c.id; c.title = d.title;
}
const rank = (c) => { const i = order.indexOf(c.slug); return i >= 0 ? i : 1000 + new Date(c.createdAt).getTime() / 1e13; };
free.sort((a, b) => rank(a) - rank(b));

// 日本時間の枠を、今+20分以降から順に作る
const jst = (y, m, d, h) => Date.UTC(y, m, d, h - 9, 0, 0);
const now = Date.now() + 20 * 60 * 1000;
const n = new Date(Date.now() + 9 * 3600 * 1000);
const out = [];
for (let day = 0; out.length < free.length && day < 120; day++) {
  for (const h of slots) {
    const t = jst(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + day, h);
    if (t < now || taken.has(t)) continue;
    out.push(t);
    if (out.length >= free.length) break;
  }
}
for (let i = 0; i < free.length; i++) {
  const c = free[i]; const t = new Date(out[i]);
  const label = new Date(out[i] + 9 * 3600 * 1000).toISOString().slice(5, 16).replace('T', ' ');
  if (args.includes('--dry')) { console.log(`${label} JST  ${c.slug}  ${c.title}`); continue; }
  await new Promise((r) => setTimeout(r, 1200)); // 管理APIは回数制限が厳しい
  const r = await fetch(`${MGMT}/contents/articles/${c.id}/reservation`, {
    method: 'PUT', headers: { ...KEY, 'content-type': 'application/json' }, body: JSON.stringify({ publishTime: t.toISOString() }),
  });
  console.log(`${r.ok ? '予約' : '失敗 ' + r.status}  ${label} JST  ${c.slug}  ${c.title}`);
}
if (!free.length) console.log('予約できる下書きはありません');
