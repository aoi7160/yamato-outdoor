/**
 * Cloudflare Workers で配信したときの入口(wrangler.jsonc の main)。
 * /api/* は server/api.js、それ以外はビルドした静的ファイル(dist/)を返す。
 * scheduled は毎朝のBIの取り込み(server/bi.js)。
 */
import { handleApi } from './api.js';
import { dailySync } from './bi.js';

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return handleApi(request, env, (p) => ctx.waitUntil(p));
    return env.ASSETS.fetch(request);
  },
  // 毎朝6:15(日本時間)の取り込み(wrangler.jsonc の triggers)。BIタブの数字と健康診断をD1に残す
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(dailySync(env).catch((e) => console.error('bi dailySync', e)));
  },
};
