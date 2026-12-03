#!/usr/bin/env node
/**
 * 図解(SVG)・サムネイル(HTML)を画像に書き出す道具。Playwright(このコンテナに入っている)で描いて、WebPにする。
 * フォントは Zen Kaku Gothic New / Schibsted Grotesk / Zen Old Mincho を ~/.fonts に入れておく(docs/design.md)。
 *
 *   node .claude/skills/write-article/render.mjs <入力.svg|入力.html> <出力.webp> [幅px=1600]
 *
 * SVGは viewBox の比率のまま、指定の幅で書き出す。HTMLは 1600×900(サムネイル)など、bodyの大きさで書き出す。
 */
import { createRequire } from 'node:module';
// Playwright はコンテナ全体に入っている(リポジトリの依存には入れない)。require の探索に任せる
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const [input, output, widthArg] = process.argv.slice(2);
if (!input || !output) { console.error('使い方: render.mjs <入力.svg|入力.html> <出力.webp> [幅]'); process.exit(1); }
const width = Number(widthArg || 1600);
const src = readFileSync(input, 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
let png = resolve(output.replace(/\.\w+$/, '') + '.tmp.png');

if (input.endsWith('.svg')) {
  const vb = /viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)/.exec(src);
  const ratio = vb ? Number(vb[2]) / Number(vb[1]) : 0.75;
  const height = Math.round(width * ratio);
  await page.setViewportSize({ width, height });
  const svg = src.replace(/<svg\b/, `<svg width="${width}" height="${height}"`);
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#0d1218}svg{display:block}</style></head><body>${svg}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: png, clip: { x: 0, y: 0, width, height } });
} else {
  await page.setViewportSize({ width, height: Math.round(width * 9 / 16) });
  await page.goto('file://' + resolve(input));
  await page.evaluate(() => document.fonts.ready);
  const box = await page.evaluate(() => ({ w: document.body.scrollWidth, h: document.body.scrollHeight }));
  await page.setViewportSize({ width: box.w, height: box.h });
  await page.screenshot({ path: png, fullPage: true });
}
await browser.close();
execFileSync('convert', [png, '-quality', '82', '-define', 'webp:method=6', output]);
execFileSync('rm', ['-f', png]);
console.log(`書き出し:${output}(${Math.round(readFileSync(output).length / 1024)}KB)`);
