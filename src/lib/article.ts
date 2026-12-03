/**
 * microCMSのリッチエディタが吐くHTMLを、記事ページ用に少しだけ加工する。
 *  - h2 / h3 にidを振って目次からアンカーで飛べるようにする
 *  - 目次データを抜き出す
 *  - table を横スクロール用のdivで包む(スマホで表が潰れるのを防ぐ)
 *  - img に loading="lazy" を足す
 *  - 外部リンクに target と rel を補う(アフィリエイトは rel="sponsored"。対象は src/lib/affiliate.ts)
 *  - ASPのインプレッション計測用の1x1画像を外す
 * DOMParserはビルド時(Node)に無いので、素直に正規表現で処理している。
 */

import { affiliateNetworkOf, isImpressionPixel } from './affiliate';

/**
 * microCMSの画像URLにWebP変換と幅指定を付ける。
 * microCMSの画像APIはクエリで変換できるので、アップロード時の形式が
 * JPEGやPNGでも、配信はWebPになる(対応していない古い環境向けにはfm指定を外せばよい)。
 */
export const microcmsImage = (url: string, width: number, quality = 78): string => {
  if (!url.includes('microcms-assets.io')) return url;
  const [base] = url.split('?');
  return `${base}?fm=webp&w=${width}&q=${quality}`;
};

/** 幅違いの候補を並べたsrcset。表示幅に合った画像だけが落ちてくる。 */
export const microcmsSrcSet = (url: string, widths: number[] = [640, 960, 1280, 1600]): string => {
  if (!url.includes('microcms-assets.io')) return '';
  return widths.map((w) => `${microcmsImage(url, w)} ${w}w`).join(', ');
};

/** 自サイトのホスト名。これ以外へのリンクを外部リンクとして扱う。 */
const SITE_HOST = 'yamato-outdoor.com';

const hostOf = (href: string): string | null => {
  const match = /^(?:https?:)?\/\/([^/?#]+)/i.exec(href);
  return match ? match[1].toLowerCase() : null;
};

export type TocItem = {
  id: string;
  text: string;
  level: 2 | 3;
};

export type PreparedArticle = {
  html: string;
  toc: TocItem[];
  /** 読了目安(分) */
  readingMinutes: number;
};

const stripTags = (html: string): string =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .trim();

/** 見出し文字列からURLに使えるidを作る。日本語はそのまま残さずに連番で逃がす。 */
const slugifyHeading = (text: string, index: number): string => {
  const ascii = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 40);
  return ascii ? `${ascii}-${index}` : `sec-${index}`;
};

/**
 * 本文の内部リンクのうち、まだ公開されていない記事(予約公開の待ち・下書き)を指すものを、リンクを外した文字に戻す。
 * 記事は予約公開で毎日増えるので、先に書いた記事から後で公開される記事へのリンクを最初から入れておき、
 * 相手が公開されて再ビルドされた時点でリンクとして出す(404へのリンクを作らない)。
 * 判定するのは /<ジャンル>/<カテゴリ>/<記事slug>/ の形(3階層)のURLだけ。
 */
const unlinkUnpublished = (html: string, published: ReadonlySet<string>): string =>
  html.replace(/<a\b([^>]*?)>([\s\S]*?)<\/a>/gi, (match, attrs: string, inner: string) => {
    const href = /\shref=["']([^"']+)["']/i.exec(attrs)?.[1];
    if (!href) return match;
    const host = hostOf(href);
    if (host && host !== SITE_HOST && !host.endsWith(`.${SITE_HOST}`)) return match;
    const path = href.replace(/^(?:https?:)?\/\/[^/]+/i, '').split(/[?#]/)[0];
    const parts = path.split('/').filter(Boolean);
    if (parts.length !== 3) return match;
    return published.has(parts[2]) ? match : inner;
  });

export const prepareArticle = (
  source: string | undefined | null,
  publishedSlugs?: ReadonlySet<string>,
): PreparedArticle => {
  const toc: TocItem[] = [];
  if (!source) return { html: '', toc, readingMinutes: 0 };

  let index = 0;

  // 見出しにidを付けつつ目次を集める。既にidがあればそれを尊重する。
  let html = (publishedSlugs ? unlinkUnpublished(source, publishedSlugs) : source).replace(
    /<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi,
    (_match, levelStr: string, attrs: string, inner: string) => {
      const level = Number(levelStr) as 2 | 3;
      const text = stripTags(inner);
      if (!text) return _match;

      index += 1;
      const existing = /\sid=["']([^"']+)["']/i.exec(attrs);
      const id = existing ? existing[1] : slugifyHeading(text, index);
      const nextAttrs = existing ? attrs : `${attrs} id="${id}"`;

      toc.push({ id, text, level });
      return `<h${level}${nextAttrs}>${inner}</h${level}>`;
    },
  );

  // 表は必ず横スクロールできる箱に入れる
  html = html.replace(/<table([\s\S]*?)<\/table>/gi, (match) => `<div class="table-scroll">${match}</div>`);

  // 本文中の画像: WebP配信 + srcset + 遅延読み込み。
  // 記事の重さはほとんど画像で決まるので、ここは自動で効かせる。
  html = html.replace(/<img\b([^>]*?)\/?>/gi, (match, rawAttrs: string) => {
    let attrs = rawAttrs.replace(/\s+$/, '');
    const src = /\ssrc=["']([^"']+)["']/i.exec(attrs)?.[1];

    // ASPのリンクコードに付いてくる表示回数計測の1x1画像は外す(理由は src/lib/affiliate.ts)
    if (isImpressionPixel(attrs, src ? hostOf(src) : null)) return '';

    if (src && src.includes('microcms-assets.io')) {
      const srcset = microcmsSrcSet(src);
      attrs = attrs.replace(src, microcmsImage(src, 1280));
      if (srcset && !/\ssrcset=/i.test(attrs)) {
        attrs += ` srcset="${srcset}" sizes="(max-width: 48rem) 100vw, 40rem"`;
      }
    }
    if (!/\bloading\s*=/i.test(attrs)) attrs += ' loading="lazy" decoding="async"';
    return `<img${attrs}>`;
  });

  // 外部リンクは別タブで開き、rel を補う。
  // microCMSのリッチエディタは rel を付けてくれないので、ここで一律に足しておく
  // (記事ごとに手で書くと、必ずどこかで抜ける)。
  html = html.replace(/<a\b([^>]*?)>/gi, (match, rawAttrs: string) => {
    let attrs: string = rawAttrs;
    const href = /\shref=["']([^"']+)["']/i.exec(attrs)?.[1];
    if (!href) return match;

    const host = hostOf(href);
    // 相対リンク・アンカー・自サイトへのリンクはそのまま
    if (!host || host === SITE_HOST || host.endsWith(`.${SITE_HOST}`)) return match;

    const network = affiliateNetworkOf(host);
    if (!/\btarget\s*=/i.test(attrs)) attrs += ' target="_blank"';
    if (!/\brel\s*=/i.test(attrs)) {
      attrs += network ? ' rel="sponsored nofollow noopener noreferrer"' : ' rel="noopener noreferrer"';
    } else if (network && !/\brel\s*=\s*["'][^"']*sponsored/i.test(attrs)) {
      // ASPのリンクコードは rel="nofollow" だけ付いてくることが多い。sponsored を必ず足す
      attrs = attrs.replace(/\brel\s*=\s*(["'])/i, (_m, q: string) => `rel=${q}sponsored `);
    }
    // GA4の click_outbound に、どのASPのリンクかを載せる(src/components/AnalyticsEvents.astro)
    if (network && !/\bdata-affiliate\s*=/i.test(attrs)) attrs += ` data-affiliate="${network}"`;
    return `<a${attrs}>`;
  });

  // 日本語の読む速度をおよそ600文字/分として概算
  const chars = stripTags(source).replace(/\s+/g, '').length;
  const readingMinutes = Math.max(1, Math.round(chars / 600));

  return { html, toc, readingMinutes };
};

/** 2026-08-07 のような表記にする。ドット区切りのほうが誌面が締まる。 */
export const formatDate = (value: string | undefined): string => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
};

/**
 * 本文の取り出し。
 * リッチエディタ(`content`)とHTML入稿(`contentHtml`)の2通りがあり、
 * HTMLが入っている記事はそちらを本文として使う。
 * リッチエディタはHTMLを入力するとエスケープしてしまうので、`note` や
 * `checklist` のような装飾クラスを使う記事は `contentHtml` 側に書く。
 */
export const pickContent = (article: { content?: string; contentHtml?: string }): string =>
  article.contentHtml?.trim() || article.content || '';

/**
 * よくある質問の正規化。
 * microCMSの繰り返しフィールドは `question` / `answer` で作ることが多いが、
 * `q` / `a` で作ってしまった場合でも拾えるようにしておく。
 * 質問と回答が両方そろっている項目だけを返す(片方だけだと構造化データが不正になる)。
 */
export const normalizeFaq = (
  value: { question?: string; answer?: string; q?: string; a?: string }[] | undefined | null,
): { q: string; a: string }[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => ({
      q: (item.question ?? item.q ?? '').trim(),
      a: (item.answer ?? item.a ?? '').trim(),
    }))
    .filter((item) => item.q && item.a);
};

/**
 * タグの正規化。
 * microCMSのフィールドが「複数テキスト」なら配列、「テキストフィールド」なら
 * 「A, B, C」のような1本の文字列で届く。どちらでも同じ形にして返す。
 */
export const normalizeTags = (value: string[] | string | undefined | null): string[] => {
  if (!value) return [];
  const list = Array.isArray(value) ? value : value.split(/[,、\/｜|]/);
  return list.map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
};
