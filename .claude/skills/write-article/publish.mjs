#!/usr/bin/env node
/**
 * 記事フォルダ(article.json + 画像)を microCMS に入れる道具。
 * APIキーは環境のネットワークシークレットとして通信のときに付く(ここにもコマンドにも書かない)。
 *
 * 使い方(リポジトリの直下で):
 *   node .claude/skills/write-article/publish.mjs <記事フォルダ>                 下書きとして入れる(既定)
 *   node .claude/skills/write-article/publish.mjs <記事フォルダ> --reserve 2026-12-05T07:00:00+09:00   予約公開
 *   node .claude/skills/write-article/publish.mjs <記事フォルダ> --publish      すぐ公開
 *   node .claude/skills/write-article/publish.mjs <記事フォルダ> --dry          アップロードせずに中身だけ確かめる
 *
 * 記事フォルダの形:
 *   article.json … { "title", "slug", "description", "category"(boots/backpack/wear/accessories/beginner/route),
 *                    "tags": [..], "html": "<p>…</p>", "faq": [{ "question", "answer" }],
 *                    "thumbnail": "images/thumb.webp"(フォルダ内の画像、またはmicroCMSの画像URL),
 *                    "id"(任意。既にある記事を上書きするときのコンテンツID。無ければ slug を使う),
 *                    "reviewItem" / "reviewBrand" / "reviewRating"(任意) }
 *   images/…     … 本文の <img src="images/xxx.webp"> で参照する画像。アップロードして microCMS のURLに置き換える
 *
 * アップロードした画像のURLは images/.uploaded.json に残し、2回目からは上げ直さない。
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
// このコンテナでは、Node の fetch は環境変数のプロキシを使わない(APIキーがプロキシで付かず Forbidden になる)。
// NODE_USE_ENV_PROXY=1 を付けて自分を起動し直す
if (!process.env.NODE_USE_ENV_PROXY && (process.env.HTTPS_PROXY || process.env.https_proxy)) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['--no-warnings', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(r.status ?? 1);
}


const DOMAIN = process.env.MICROCMS_SERVICE_DOMAIN || 'yamato-outdoor';
const CONTENT = `https://${DOMAIN}.microcms.io/api/v1`;
const MGMT = `https://${DOMAIN}.microcms-management.io/api/v1`;
const KEY = { 'X-MICROCMS-API-KEY': 'injected-by-proxy' };
const CATEGORIES = {
  route: 'e2h74v61nxbv', beginner: 'h4k1-bdi8t4', accessories: 'uq4cu96t8u',
  wear: 'cc4lzdsd8z', backpack: 'l_zz_w-wmb', boots: '3i8pmsszw2',
};

const [dir, ...rest] = process.argv.slice(2);
if (!dir) { console.error('記事フォルダを指定してください'); process.exit(1); }
const flag = (name) => rest.includes(name);
const opt = (name) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };

const a = JSON.parse(readFileSync(join(dir, 'article.json'), 'utf8'));
const cacheFile = join(dir, 'images', '.uploaded.json');
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};

const mime = (f) => ({ webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', gif: 'image/gif' })[f.split('.').pop().toLowerCase()] || 'application/octet-stream';

async function upload(rel) {
  if (/^https?:\/\//.test(rel)) return rel;
  if (cache[rel]) return cache[rel];
  const path = join(dir, rel);
  if (!existsSync(path)) throw new Error(`画像がありません:${path}`);
  if (flag('--dry')) return `https://example.invalid/${rel}`;
  const form = new FormData();
  form.append('file', new Blob([readFileSync(path)], { type: mime(path) }), `${a.slug}-${basename(path)}`);
  const res = await fetch(`${MGMT}/media`, { method: 'POST', headers: KEY, body: form });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.url) throw new Error(`画像のアップロードに失敗:${rel} ${res.status} ${JSON.stringify(j)}`);
  cache[rel] = j.url;
  writeFileSync(cacheFile, JSON.stringify(cache, null, 1));
  return j.url;
}

// 本文の画像を置き換える
let html = a.html;
const srcs = [...new Set([...html.matchAll(/<img\b[^>]*\ssrc=["']([^"']+)["']/gi)].map((m) => m[1]).filter((s) => !/^https?:/.test(s)))];
for (const s of srcs) html = html.split(`"${s}"`).join(`"${await upload(s)}"`);
if (/src=["'](?!https?:)/i.test(html)) throw new Error('本文に置き換えられていない画像があります');
if (/【(要実測|要確認|体験を入れる)/.test(html)) throw new Error('本文に【要実測】などの目印が残っています。公開できる文にしてから入れてください');

const thumbnail = a.thumbnail ? await upload(a.thumbnail) : undefined;
if (!thumbnail) throw new Error('thumbnail(必須)がありません');
const category = CATEGORIES[a.category] || a.category;

const body = {
  title: a.title, slug: a.slug, description: a.description, category, thumbnail,
  contentHtml: html,
  tags: Array.isArray(a.tags) ? a.tags.join(' / ') : a.tags,
  faq: (a.faq || []).map((f) => ({ fieldId: 'faqItem', question: f.question, answer: f.answer })),
};
for (const k of ['reviewItem', 'reviewBrand', 'reviewRating']) if (a[k] !== undefined) body[k] = a[k];

const id = a.id || a.slug;
if (flag('--dry')) {
  console.log(JSON.stringify({ id, ...body, contentHtml: `${html.length}字` }, null, 1));
  process.exit(0);
}

const exists = (await fetch(`${MGMT}/contents/articles/${id}`, { headers: KEY })).ok;
const status = flag('--publish') ? '' : '?status=draft';
const res = await fetch(`${CONTENT}/articles/${id}${status}`, {
  method: exists ? 'PATCH' : 'PUT',
  headers: { ...KEY, 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const j = await res.json().catch(() => ({}));
if (!res.ok) throw new Error(`記事の入稿に失敗:${res.status} ${JSON.stringify(j)}`);
console.log(`${exists ? '更新' : '作成'}:${id}(${flag('--publish') ? '公開' : '下書き'})`);

const reserve = opt('--reserve');
if (reserve) {
  const r = await fetch(`${MGMT}/contents/articles/${id}/reservation`, {
    method: 'PUT', headers: { ...KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ publishTime: new Date(reserve).toISOString() }),
  });
  if (!r.ok) throw new Error(`予約に失敗:${r.status} ${await r.text()}`);
  console.log(`予約公開:${new Date(reserve).toISOString()}`);
}
