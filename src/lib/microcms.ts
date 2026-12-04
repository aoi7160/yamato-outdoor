import { createClient } from 'microcms-js-sdk';
import type { MicroCMSListResponse, MicroCMSImage } from 'microcms-js-sdk';

const serviceDomain = import.meta.env.MICROCMS_SERVICE_DOMAIN;
const apiKey = import.meta.env.MICROCMS_API_KEY;

// MICROCMS_SERVICE_DOMAIN / MICROCMS_API_KEY が未設定の場合はclientをnullにする。
// microCMSアカウント作成前でもビルドが落ちないようにするための措置。
export const client = serviceDomain && apiKey ? createClient({ serviceDomain, apiKey }) : null;

// microCMS「記事(articles)」APIのスキーマに対応する型。
// フィールド設計は docs/microcms-schema.md を参照。
export type Category = {
  id: string;
  name: string;
  slug: string;
  /** microCMS側で「ジャンル」を持たせる場合に使う(mountain-climbing / fishing / camp)。
      未設定でも src/lib/taxonomy.ts のフォールバックで解決される。 */
  genre?: string;
};

/** microCMSの繰り返しフィールドで作るQ&A。フィールドIDの揺れを吸収したいので広めに受ける。 */
export type FaqEntry = {
  fieldId?: string;
  question?: string;
  answer?: string;
  q?: string;
  a?: string;
};

export type Article = {
  id: string;
  publishedAt: string;
  revisedAt: string;
  title: string;
  slug: string;
  description: string;
  thumbnail?: MicroCMSImage;
  content: string;
  /**
   * HTMLで入稿するときの本文(テキストエリア)。
   * リッチエディタはHTMLを入力してもエスケープしてしまい、`note` や `checklist` の
   * ような装飾クラスが使えないため、HTMLで書きたい記事はこちらに入れる。
   * 入っていればこちらが優先され、空ならリッチエディタの `content` を使う。
   */
  contentHtml?: string;
  category?: Category;
  /** microCMS側が「複数テキスト」でも「テキストフィールド」でも受け取れるようにしておく */
  tags?: string[] | string;
  /** よくある質問。入れた記事だけFAQPageの構造化データとQ&A欄が出る */
  faq?: FaqEntry[];
  /** レビュー記事のときだけ入れる。埋めるとReviewの構造化データが出る */
  reviewItem?: string;
  reviewBrand?: string;
  reviewRating?: number | string;
};

// 公開済みの記事だけに絞る条件。
// microCMSのAPIキーで「下書きの全取得」がONになっていると、一覧のGETが下書き・予約待ちの記事まで返す
// (2026-12-04に予約待ちの記事がサイトの一覧に出てしまった原因)。キーの権限に関係なく、
// サイトのビルドでは公開日時のある記事だけを使う。
const PUBLISHED = 'publishedAt[exists]';
const onlyPublished = (filters?: unknown) =>
  typeof filters === 'string' && filters ? `${PUBLISHED}[and]${filters}` : PUBLISHED;

export const getArticles = async (
  queries?: Record<string, unknown>,
): Promise<MicroCMSListResponse<Article>> => {
  if (!client) return { contents: [], totalCount: 0, offset: 0, limit: 0 };
  return client.getList<Article>({
    endpoint: 'articles',
    queries: { ...queries, filters: onlyPublished(queries?.filters) },
  });
};

export const getArticleBySlug = async (slug: string): Promise<Article | null> => {
  if (!client) return null;
  const res = await client.getList<Article>({
    endpoint: 'articles',
    queries: { filters: onlyPublished(`slug[equals]${slug}`), limit: 1 },
  });
  return res.contents[0] ?? null;
};

export const getCategories = async (): Promise<Category[]> => {
  if (!client) return [];
  const res = await client.getList<Category>({ endpoint: 'categories', queries: { limit: 100 } });

  // `genre` が未設定のカテゴリは、taxonomy.ts のフォールバックで登山扱いになる。
  // 気づかないまま公開すると /mountain-climbing/fishing/ のような矛盾したURLが
  // できてしまうので、ビルドログに出しておく(ビルドは止めない)。
  const missing = res.contents.filter((c) => !c.genre);
  if (missing.length > 0) {
    console.warn(
      `[microCMS] categories に genre 未設定が ${missing.length} 件あります: ` +
        `${missing.map((c) => `${c.name}(${c.slug})`).join(', ')}\n` +
        '          → microCMSの categories で genre を設定してください(docs/microcms-schema.md)。',
    );
  }

  return res.contents;
};

export const getAllArticleSlugs = async (): Promise<string[]> => {
  if (!client) return [];
  // fields・limit は queries の中に書かないと効かない(外に書くと既定の10件しか返らない)
  const res = await client.getList<Article>({
    endpoint: 'articles',
    queries: { fields: 'slug', limit: 100, filters: PUBLISHED },
  });
  return res.contents.map((a) => a.slug);
};

// 画面プレビュー用: 下書き状態のコンテンツをcontentId + draftKeyで取得する。
export const getArticleDraft = async (
  contentId: string,
  draftKey: string,
): Promise<Article | null> => {
  if (!client) return null;
  try {
    return await client.getListDetail<Article>({
      endpoint: 'articles',
      contentId,
      queries: { draftKey },
    });
  } catch {
    return null;
  }
};
