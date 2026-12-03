/**
 * 承認トレイの読み書き(Cloudflare D1)。Notionの代わり(2026-12-01 CEOの方針:YAMATO OUTDOORではNotionを使わない)。
 *
 * 各部(Claude)は、依頼を approvals 表に1件1行で積む(.claude/skills/yamato-ops/basecamp.mjs)。
 * コンソールはここを読み、CEOが押した「承認 / 修正依頼 / 差し戻し」を書き戻す。
 * 次にClaudeが承認トレイを処理するとき、その判断と指示を読んで動く(手順は console/README.md 11章)。
 *
 *   DB(D1のバインディング) … wrangler.jsonc の d1_databases。初回のデプロイで自動で作られる
 *
 * 1件の形:
 *   title / state / from_dept / type / basis(1行に1つ)/ effect / summary
 *   detail  … 本文のJSON(article・links・changes・diffs・draft・images・preview。console/README.md 11-1)
 *   history … 判断の履歴 [{ by: 'ceo'|'agent', title: 'CEOの判断(日時)…', lines: ['…'] }]
 */
import { putDraft } from './cms.js';
import { SCHEMA, SIZES, STATES } from './schema.js';

export { STATES };
const LIMIT = { note: 2000, comment: 1000, comments: 50, where: 300 };
const cleanId = (s) => String(s ?? '').replace(/-/g, '').match(/[0-9a-f]{32}/i)?.[0]?.toLowerCase() ?? '';

/** 表がなければ作る(Workerが生きている間、データベースごとに1回だけ) */
const readyFor = new WeakMap();
export function ensureSchema(env) {
  let ready = readyFor.get(env.DB);
  if (!ready) {
    ready = (async () => {
      for (const sql of SCHEMA) {
        try {
          await env.DB.prepare(sql).run();
        } catch (e) {
          // すでにある列への ALTER だけは失敗してよい(schema.js の説明)
          if (!/^\s*ALTER/i.test(sql)) throw e;
        }
      }
    })().catch((e) => {
      readyFor.delete(env.DB);
      throw e;
    });
    readyFor.set(env.DB, ready);
  }
  return ready;
}

const lines = (s) => String(s ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
const parse = (s, fallback) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};

function toItem(r, bodies) {
  const item = {
    id: r.id,
    notionUrl: '',
    createdAt: r.created_at,
    title: r.title || '(件名なし)',
    state: STATES.includes(r.state) ? r.state : '承認待ち',
    from: r.from_dept ?? '',
    type: r.type ?? '',
    basis: lines(r.basis),
    effect: r.effect ?? '',
    summary: r.summary ?? '',
    instruction: r.instruction ?? '',
    size: r.size ?? '',
    round: r.round ?? 0,
    decidedAt: r.decided_at ?? null,
  };
  if (!bodies) return item;
  const detail = parse(r.detail, undefined);
  return {
    ...item,
    detail: detail && typeof detail === 'object' ? detail : null,
    detailError: detail === undefined ? '本文のJSONが読めません(Claudeが書き直す必要があります)' : '',
    history: Array.isArray(parse(r.history, [])) ? parse(r.history, []) : [],
  };
}

/**
 * 依頼の一覧(新しい順に50件)。承認待ち・修正依頼は本文(詳細・履歴)まで返す。判断済みは直近10件だけ本文を返す。
 * bodies=false なら本文は返さない(件数と件名だけ。ナビのバッジ・ダッシュボード用)
 */
export async function listApprovals(env, { bodies = true } = {}) {
  await ensureSchema(env);
  const { results } = await env.DB.prepare('SELECT * FROM approvals ORDER BY created_at DESC LIMIT 50').all();
  let decidedRead = 0;
  return (results ?? []).map((r) => {
    const open = r.state === '承認待ち' || r.state === '修正依頼';
    const withBody = bodies && (open || decidedRead++ < 10);
    return toItem(r, withBody);
  });
}

/* ---------- 書き戻し(CEOの判断) ---------- */

const cap = (s, n) => String(s ?? '').trim().slice(0, n);
/** 日本時間の「2026-10-13 21:40」 */
const jst = (d) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');

/**
 * @param {{ action: 'approve' | 'reject' | 'revise' | 'reopen', note?: string, size?: string, comments?: { where: string, text: string }[], toCms?: boolean }} input
 */
export async function decide(env, rawId, input, now = new Date()) {
  const id = cleanId(rawId);
  if (!id) throw Object.assign(new Error('依頼のIDが正しくありません'), { status: 400 });
  const action = input?.action;
  if (!['approve', 'reject', 'revise', 'reopen'].includes(action)) throw Object.assign(new Error('判断の種類が正しくありません'), { status: 400 });

  await ensureSchema(env);
  const row = await env.DB.prepare('SELECT * FROM approvals WHERE id = ?').bind(id).first();
  if (!row) throw Object.assign(new Error('承認トレイの依頼ではありません'), { status: 404 });

  const note = cap(input.note, LIMIT.note);
  const comments = (Array.isArray(input.comments) ? input.comments : [])
    .slice(0, LIMIT.comments)
    .map((c) => ({ where: cap(c?.where, LIMIT.where), text: cap(c?.text, LIMIT.comment) }))
    .filter((c) => c.text);
  const size = SIZES.includes(input.size) ? input.size : '小さな修正';
  if (action === 'revise' && !note && comments.length === 0)
    throw Object.assign(new Error('修正依頼には、全体への指示か箇所ごとの指示を1つ以上書いてください'), { status: 400 });

  // 記事の依頼を承認するとき、希望があればmicroCMSに下書きとして入稿してから「承認」にする(失敗したら状態は変えない)
  let cms = null;
  if (action === 'approve' && input.toCms) {
    const detail = parse(row.detail, null);
    if (!detail?.article) throw Object.assign(new Error('この依頼には記事の本文がありません'), { status: 400 });
    cms = await putDraft(env, detail.article);
  }

  const round = (row.round ?? 0) + (action === 'revise' ? 1 : 0);
  const state = { approve: '承認', reject: '差し戻し', revise: '修正依頼', reopen: '承認待ち' }[action];

  // 判断の履歴(Claudeは次の処理でこれを読む)
  const label = action === 'revise' ? `修正依頼(${size}・${round}回目)` : action === 'reopen' ? '判断の取り消し' : state;
  const entry = { by: 'ceo', title: `CEOの判断(${jst(now)})${label}`, lines: [] };
  if (note) entry.lines.push(action === 'revise' ? `全体:${note}` : `メモ:${note}`);
  for (const c of comments) entry.lines.push(`「${c.where || '(箇所の指定なし)'}」:${c.text}`);
  if (cms) {
    entry.lines.push(`microCMSに下書きとして入稿(コンテンツID ${cms.contentId})。公開はmicroCMSの画面で行う:${cms.editUrl}`);
    if (cms.dropped.length) entry.lines.push(`入稿できなかった項目(microCMSで手で入れる):${cms.dropped.join('、')}`);
  }
  const history = [...(Array.isArray(parse(row.history, [])) ? parse(row.history, []) : []), entry];

  const instruction = action === 'revise' ? [note, ...comments.map((c) => `「${c.where}」${c.text}`)].filter(Boolean).join('\n') : row.instruction;
  await env.DB.prepare(
    'UPDATE approvals SET state = ?, decided_at = ?, instruction = ?, size = ?, round = ?, history = ? WHERE id = ?',
  )
    .bind(state, now.toISOString(), instruction ?? '', action === 'revise' ? size : row.size ?? '', round, JSON.stringify(history), id)
    .run();
  return { id, state, round, cms };
}

export const dbMissing = (env) => (env.DB && typeof env.DB.prepare === 'function' ? [] : ['DB(D1のバインディング)']);
