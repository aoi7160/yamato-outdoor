/**
 * BIタブ(/bi/)の描画。数字は /api/bi(D1に貯めた日次。server/bi.js)から読むだけで、GA4・Search Consoleを直接は叩かない。
 * 図は SVG を1回描くだけ(アニメーションしない。CLAUDE.md のfps制約)。
 *
 * 指標の並びと「なぜその指標か」は console/BI.md。段階0(立ち上げ期)の先行指標を一番上に置く。
 */
import { esc } from './store';

type Row = { dim: string; cur: number; prev: number };
type Period = Record<string, any>;
export type BiData = {
  range: { from: string; to: string; prevFrom: string; prevTo: string; days: number; today: string };
  dates: string[];
  series: Record<string, (number | null)[]>;
  cur: Period;
  prev: Period;
  channels: Row[];
  aiSources: Row[];
  sources: Row[];
  regions: Row[];
  devices: Row[];
  cv: Row[];
  outbound: Row[];
  pages: any[];
  queries: { query: string; clicks: number; impressions: number; position: number | null; brand: boolean; firstSeen: string }[];
  queryStats: { count: number; prevCount: number; top3: number; top10: number; striking: number; brand: number };
  coverage: { source: string; min: string; max: string; days: number }[];
  psi: { date: string; metric: string; dim: string; value: number }[];
  customDims: string[] | null;
  lastSync: any;
  health: { at: string; checks: Check[] } | null;
};
export type Check = { id: string; label: string; ok: boolean | null; detail: string; fix: string };

const nf = new Intl.NumberFormat('ja-JP');
export const fmtN = (v: number | null | undefined, digits = 0) =>
  v == null || !Number.isFinite(v) ? '—' : nf.format(Math.round(v * 10 ** digits) / 10 ** digits);
const fmtP = (v: number | null | undefined, digits = 1) => (v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(digits)}%`);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const fmtSec = (s: number | null) => {
  if (s == null || !Number.isFinite(s)) return '—';
  const m = Math.floor(s / 60);
  return m ? `${m}分${Math.round(s % 60)}秒` : `${Math.round(s)}秒`;
};

/* ---------- タイル ---------- */

type Tile = {
  label: string;
  value: string;
  /** 前の期間との比較(数なら±%、率ならポイント) */
  delta?: { text: string; dir: 'up' | 'down' | 'flat' } | null;
  sub?: string;
  /** 「母数不足」「要登録」など。値より目立たせない */
  flag?: string;
  spark?: (number | null)[];
  hint: string;
};

function deltaCount(cur: number | null, prev: number | null): Tile['delta'] {
  if (cur == null || prev == null) return null;
  if (prev === 0) return cur > 0 ? { text: '前期間 0 →', dir: 'up' } : { text: '±0', dir: 'flat' };
  const p = (cur - prev) / prev;
  return { text: `${p >= 0 ? '+' : ''}${(p * 100).toFixed(0)}%`, dir: Math.abs(p) < 0.005 ? 'flat' : p > 0 ? 'up' : 'down' };
}
function deltaRate(cur: number | null, prev: number | null): Tile['delta'] {
  if (cur == null || prev == null) return null;
  const d = (cur - prev) * 100;
  return { text: `${d >= 0 ? '+' : ''}${d.toFixed(1)}pt`, dir: Math.abs(d) < 0.05 ? 'flat' : d > 0 ? 'up' : 'down' };
}

function sparkSvg(values: (number | null)[]) {
  const pts = values.map((v, i) => ({ v, i })).filter((p) => p.v != null) as { v: number; i: number }[];
  if (pts.length < 2) return '';
  const max = Math.max(...pts.map((p) => p.v), 1);
  const W = 120;
  const H = 28;
  const x = (i: number) => (i / Math.max(values.length - 1, 1)) * W;
  const y = (v: number) => H - 2 - (v / max) * (H - 4);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  return `<svg class="bi-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" /></svg>`;
}

function tileHtml(t: Tile) {
  return `<div class="bi-tile" title="${esc(t.hint)}">
    <p class="bi-tile__label">${esc(t.label)}</p>
    <p class="bi-tile__value">${esc(t.value)}${t.sub ? `<span class="bi-tile__sub">${esc(t.sub)}</span>` : ''}</p>
    <p class="bi-tile__meta">${t.delta ? `<span class="bi-delta bi-delta--${t.delta.dir}">${esc(t.delta.text)}</span>` : '<span class="bi-delta">比較なし</span>'}${t.flag ? `<span class="bi-flag">${esc(t.flag)}</span>` : ''}</p>
    ${t.spark ? sparkSvg(t.spark) : ''}
    <p class="bi-tile__hint">${esc(t.hint)}</p>
  </div>`;
}

const group = (title: string, why: string, tiles: Tile[]) => `<section class="panel bi-group">
  <h2 class="panel__title">${esc(title)}</h2>
  <p class="note bi-group__why">${esc(why)}</p>
  <div class="bi-tiles">${tiles.map(tileHtml).join('')}</div>
</section>`;

/* ---------- 推移の図(折れ線。前の期間を点線で重ねる。ホバーで値) ---------- */

function lineChart(id: string, title: string, d: BiData, key: string, unit: string) {
  const all = d.series[key] ?? [];
  const n = d.range.days;
  const cur = all.slice(n);
  const prev = all.slice(0, n);
  const vals = [...cur, ...prev].filter((v): v is number => v != null);
  if (!vals.length) return `<figure class="bi-chart"><figcaption>${esc(title)}</figcaption><p class="note">データがありません(取り込み前か、未接続)。</p></figure>`;
  const max = Math.max(...vals, 1);
  const W = 640;
  const H = 180;
  const L = 36;
  const B = 22;
  const x = (i: number) => L + (i / Math.max(n - 1, 1)) * (W - L - 8);
  const y = (v: number) => 8 + (1 - v / max) * (H - B - 8);
  const path = (arr: (number | null)[]) => {
    let out = '';
    let pen = false;
    arr.forEach((v, i) => {
      if (v == null) return void (pen = false);
      out += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return out;
  };
  const ticks = [0, max / 2, max].map((v) => `<g><line x1="${L}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" class="bi-grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="bi-axis">${fmtN(v)}</text></g>`).join('');
  const dates = d.dates.slice(n);
  const labels = [0, Math.floor((n - 1) / 2), n - 1].map((i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}" class="bi-axis">${dates[i]?.slice(5).replace('-', '/') ?? ''}</text>`).join('');
  const sum = (arr: (number | null)[]) => arr.reduce<number>((t, v) => t + (v ?? 0), 0);
  return `<figure class="bi-chart" data-chart="${id}">
    <figcaption>${esc(title)}<span class="note">期間の合計 ${fmtN(sum(cur))}${esc(unit)}(前の期間 ${fmtN(sum(prev))})</span></figcaption>
    <div class="bi-legend"><span class="bi-key bi-key--cur"></span>この期間<span class="bi-key bi-key--prev"></span>前の期間</div>
    <svg viewBox="0 0 ${W} ${H}" class="bi-line" role="img" aria-label="${esc(title)}の日別の推移">
      ${ticks}${labels}
      <path d="${path(prev)}" class="bi-line__prev"/>
      <path d="${path(cur)}" class="bi-line__cur"/>
      <line class="bi-cross" x1="0" x2="0" y1="8" y2="${H - B}" visibility="hidden"/>
      <rect x="${L}" y="0" width="${W - L - 8}" height="${H - B}" fill="transparent" data-hit/>
    </svg>
    <p class="bi-tip note" data-tip>グラフに触れると日ごとの値が出ます</p>
    <script type="application/json" data-points>${JSON.stringify({ dates, cur, prev, prevDates: d.dates.slice(0, n), L, W, n, unit }).replace(/</g, '\\u003c')}</script>
  </figure>`;
}

/** ホバー・タップで日ごとの値を出す(描き直さず、線を1本動かすだけ) */
export function bindCharts(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-chart]').forEach((fig) => {
    const svg = fig.querySelector('svg');
    const hit = fig.querySelector<SVGRectElement>('[data-hit]');
    const cross = fig.querySelector<SVGLineElement>('.bi-cross');
    const tip = fig.querySelector<HTMLElement>('[data-tip]');
    const p = JSON.parse(fig.querySelector('[data-points]')?.textContent ?? '{}');
    if (!svg || !hit || !cross || !tip || !p.n) return;
    const move = (clientX: number) => {
      const box = svg.getBoundingClientRect();
      const vx = ((clientX - box.left) / box.width) * p.W;
      const i = Math.max(0, Math.min(p.n - 1, Math.round(((vx - p.L) / (p.W - p.L - 8)) * (p.n - 1))));
      const cx = p.L + (i / Math.max(p.n - 1, 1)) * (p.W - p.L - 8);
      cross.setAttribute('x1', String(cx));
      cross.setAttribute('x2', String(cx));
      cross.setAttribute('visibility', 'visible');
      const v = (x: number | null) => (x == null ? '未取得' : `${fmtN(x)}${p.unit}`);
      tip.textContent = `${p.dates[i]}:${v(p.cur[i])}(前の期間の同じ位置 ${p.prevDates[i]}:${v(p.prev[i])})`;
    };
    hit.addEventListener('pointermove', (e) => move(e.clientX));
    hit.addEventListener('pointerdown', (e) => move(e.clientX));
  });
}

/* ---------- 横棒(内訳) ---------- */

function bars(rows: Row[], { total, unit = '', empty = 'データなし', label = (s: string) => s }: { total?: number; unit?: string; empty?: string; label?: (s: string) => string } = {}) {
  if (!rows.length || rows.every((r) => !r.cur && !r.prev)) return `<p class="note">${esc(empty)}</p>`;
  const max = Math.max(...rows.map((r) => r.cur), 1);
  const t = total ?? rows.reduce((s, r) => s + r.cur, 0);
  return `<ul class="bi-bars">${rows
    .map((r) => {
      const dl = deltaCount(r.cur, r.prev);
      return `<li title="前の期間 ${fmtN(r.prev)}${esc(unit)}">
        <span class="bi-bars__label">${esc(label(r.dim) || '(not set)')}</span>
        <span class="bi-bars__track"><span class="bi-bars__fill" style="width:${((r.cur / max) * 100).toFixed(1)}%"></span></span>
        <span class="bi-bars__value">${fmtN(r.cur)}${esc(unit)}<span class="note"> ${t ? fmtP(r.cur / t, 0) : ''}</span>${dl ? ` <span class="bi-delta bi-delta--${dl.dir}">${esc(dl.text)}</span>` : ''}</span>
      </li>`;
    })
    .join('')}</ul>`;
}

const CHANNEL_JA: Record<string, string> = {
  'Organic Search': '自然検索',
  Direct: '直接',
  Referral: '参照(リンク)',
  'Organic Social': 'SNS',
  'Paid Search': '検索広告',
  Email: 'メール',
  'Organic Video': '動画',
  Unassigned: '分類なし',
  'Cross-network': 'クロスネットワーク',
};
const REGION_JA: Record<string, string> = { Osaka: '大阪', Hyogo: '兵庫', Kyoto: '京都', Nara: '奈良', Shiga: '滋賀', Wakayama: '和歌山', Tokyo: '東京', Kanagawa: '神奈川', Aichi: '愛知', Saitama: '埼玉', Chiba: '千葉', Fukuoka: '福岡', Hokkaido: '北海道' };
const regionLabel = (s: string) => {
  const [c, r] = s.split('/');
  return c === 'Japan' ? (REGION_JA[r] ?? r) : `${c}${r && r !== '(not set)' ? ` ${r}` : ''}`;
};

/* ---------- 健康診断 ---------- */

export function healthHtml(h: BiData['health'] | null, live = false) {
  if (!h || !h.checks?.length) return '<p class="note">まだ診断していません。「診断する」を押すと、鍵・GA4・Search Consoleのどこが止まっているかを調べます。</p>';
  const bad = h.checks.filter((c) => c.ok === false).length;
  const at = new Date(h.at).toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' });
  return `<p class="note">${esc(at)} ${live ? 'に診断' : 'の診断(毎朝の取り込みのときに自動)'}。${bad ? `<strong class="bi-bad">${bad}件の不備</strong>` : '不備なし'}</p>
    <ul class="bi-checks">${h.checks
      .map(
        (c) => `<li class="bi-check bi-check--${c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'unknown'}">
          <span class="bi-check__mark" aria-hidden="true">${c.ok === true ? '✓' : c.ok === false ? '✕' : '・'}</span>
          <span class="bi-check__body"><strong>${esc(c.label)}</strong>${c.ok === true ? '' : c.ok === false ? '(不備)' : '(未確認)'}<br><span class="note">${esc(c.detail)}</span>${c.fix ? `<br><span class="bi-check__fix">直し方:${esc(c.fix)}</span>` : ''}</span>
        </li>`,
      )
      .join('')}</ul>`;
}

/* ---------- 本体 ---------- */

export function renderBi(d: BiData) {
  const c = d.cur;
  const p = d.prev;
  const n = d.range.days;
  const S = (k: string) => (d.series[k] ?? []).slice(n);
  const hasGa = c.hasGa;
  const hasGsc = c.hasGsc;
  const ga = (v: string) => (hasGa ? v : '—');
  const gs = (v: string) => (hasGsc ? v : '—');
  const custom = new Set(d.customDims ?? []);
  const needDim = (...keys: string[]) => (d.customDims && keys.some((k) => !custom.has(k)) ? `要登録:${keys.filter((k) => !custom.has(k)).join('・')}` : '');
  const small = (base: number, min: number) => (base < min ? `母数不足(${fmtN(base)})` : '');

  const engRate = ratio(c.engagedSessions, c.sessions);
  const readRate = ratio(c.articleReads, c.articlePv);
  const relRate = ratio(c.articleRelated, c.articlePv);
  const tocRate = ratio(c.articleToc, c.articlePv);
  const pps = ratio(c.pv, c.sessions);
  const retRate = ratio(c.returningUsers, c.newVsReturningUsers);
  const ctr = ratio(c.clicks, c.impressions);
  const qs = d.queryStats;

  // 1. 段階0の先行指標(いまの判断に使う数字)
  const stage0 = group(
    'いま見る数字(段階0:立ち上げ期の先行指標)',
    'PVはまだ母数が小さく判断に使えません。検索に「出始めたか」「名前を覚えられ始めたか」「AIに拾われ始めたか」を先に見ます(.claude/skills/yamato-analytics/metrics.md 5章)。',
    [
      { label: '検索の表示回数', value: gs(fmtN(c.impressions)), delta: hasGsc ? deltaCount(c.impressions, p.impressions) : null, spark: S('gsc.impressions'), hint: 'Googleの検索結果に出た回数(Search Console)。記事が検索に載り始めたかの一番早い合図' },
      { label: '表示されたクエリの種類', value: gs(fmtN(qs.count)), delta: hasGsc ? deltaCount(qs.count, qs.prevCount) : null, hint: 'ロングテールが増えているか。記事を足すほど増えるのが正常' },
      { label: '10位以内のクエリ', value: gs(fmtN(qs.top10)), sub: hasGsc ? ` / 3位以内 ${fmtN(qs.top3)}` : '', hint: '1ページ目に出ているクエリの数(期間の平均順位)' },
      { label: 'あと少しのクエリ(11〜20位)', value: gs(fmtN(qs.striking)), hint: 'リライトや内部リンクで1ページ目に上げられる候補。下の表で黄色の行' },
      { label: '指名検索', value: gs(fmtN(c.brandImpressions)), sub: hasGsc ? ` 表示 / ${fmtN(c.brandClicks)} クリック` : '', delta: hasGsc ? deltaCount(c.brandImpressions, p.brandImpressions) : null, hint: '「YAMATO OUTDOOR」で検索された回数。想起(名前を覚えてもらえたか)のKPI' },
      { label: 'AIからの流入', value: ga(fmtN(c.aiSessions)), sub: hasGa ? ' セッション' : '', delta: hasGa ? deltaCount(c.aiSessions, p.aiSessions) : null, spark: S('ga4.ai_sessions'), hint: 'ChatGPT・Perplexity・Gemini・Copilot・Claudeなどから来たセッション。AIに引用されたかの直接の証拠' },
    ],
  );

  // 2. リーチ
  const reach = group('リーチ(どれだけの人に届いたか)', 'ユーザーは期間内の重複を除いた人数(GA4のアクティブユーザー)。', [
    { label: `ユーザー(${c.usersWindow}日)`, value: ga(fmtN(c.users)), delta: hasGa ? deltaCount(c.users, p.users) : null, spark: S('ga4.users'), hint: `終わりの日から遡った${c.usersWindow}日のユニークユーザー(重複なし)` },
    { label: '新規ユーザー', value: ga(fmtN(c.newUsers)), delta: hasGa ? deltaCount(c.newUsers, p.newUsers) : null, spark: S('ga4.new_users'), hint: '初めて来た人。リーチの広がり' },
    { label: 'セッション', value: ga(fmtN(c.sessions)), delta: hasGa ? deltaCount(c.sessions, p.sessions) : null, spark: S('ga4.sessions'), hint: '訪問の回数' },
    { label: 'ページビュー', value: ga(fmtN(c.pv)), delta: hasGa ? deltaCount(c.pv, p.pv) : null, spark: S('ga4.pv'), hint: '見られたページの数' },
    { label: '検索クリック', value: gs(fmtN(c.clicks)), sub: hasGsc ? ` CTR ${fmtP(ctr)}` : '', delta: hasGsc ? deltaCount(c.clicks, p.clicks) : null, spark: S('gsc.clicks'), hint: 'Google検索からのクリック(Search Console。平均順位 ' + fmtN(c.position, 1) + ')' },
    { label: 'Bingの表示回数', value: fmtN(c.bingImpressions), sub: ` / ${fmtN(c.bingClicks)} クリック`, delta: deltaCount(c.bingImpressions, p.bingImpressions), spark: d.series['bing.impressions']?.slice(n), hint: 'ChatGPTの検索・Copilotは Bingの索引を使う。LLMOの先行指標' },
  ]);

  // 3. 読まれ方(回遊)
  const engage = group('読まれ方・回遊(記事が役に立っているか)', '率は母数(記事のPV30以上)を満たすまで判断に使いません。', [
    { label: 'エンゲージメント率', value: ga(fmtP(engRate)), delta: hasGa ? deltaRate(engRate, ratio(p.engagedSessions, p.sessions)) : null, flag: small(c.sessions, 30), hint: '10秒以上いた・2ページ以上見た・CVしたセッションの割合(GA4の定義)' },
    { label: '1ユーザーの滞在', value: ga(fmtSec(ratio(c.engagementSec, c.userDays))), delta: hasGa ? deltaCount(ratio(c.engagementSec, c.userDays), ratio(p.engagementSec, p.userDays)) : null, hint: '画面を前に出していた時間の、1日1人あたりの平均' },
    { label: '回遊(1訪問のページ数)', value: ga(pps == null ? '—' : pps.toFixed(2)), delta: hasGa ? deltaCount(pps, ratio(p.pv, p.sessions)) : null, flag: small(c.sessions, 30), hint: 'ページビュー ÷ セッション。1を超えた分が「次の記事も読んだ」' },
    { label: '関連記事のクリック率', value: ga(fmtP(relRate)), delta: hasGa ? deltaRate(relRate, ratio(p.articleRelated, p.articlePv)) : null, flag: small(c.articlePv, 30), hint: '記事末の関連記事が押された回数 ÷ 記事のPV。内部リンク・回遊の強さ' },
    { label: '目次の利用率', value: ga(fmtP(tocRate)), delta: hasGa ? deltaRate(tocRate, ratio(p.articleToc, p.articlePv)) : null, flag: small(c.articlePv, 30), hint: '目次が押された回数 ÷ 記事のPV。P1は目次から拾い読みする(docs/persona.md)' },
    { label: '読了率', value: ga(fmtP(readRate)), delta: hasGa ? deltaRate(readRate, ratio(p.articleReads, p.articlePv)) : null, flag: small(c.articlePv, 30), hint: '記事の90%まで読まれた割合(article_read ÷ 記事のPV)。KPIではなく記事の質の代理' },
  ]);

  // 4. 想起・関係
  const recall = group('想起・関係(また来てくれるか)', 'P1はブックマークしない読者(docs/persona.md)。2回目の訪問の入口が育っているかを見ます。', [
    { label: 'リピーターの割合', value: ga(fmtP(retRate)), delta: hasGa ? deltaRate(retRate, ratio(p.returningUsers, p.newVsReturningUsers)) : null, flag: small(c.newVsReturningUsers, 30), hint: '期間内に戻ってきた人の割合(日別の合計で計算)' },
    { label: '直接流入', value: ga(fmtN(c.directSessions)), delta: hasGa ? deltaCount(c.directSessions, p.directSessions) : null, hint: 'URLを打つ・ブックマークから来た訪問。立ち上げ期は自分のアクセスが混ざる(内部トラフィックの除外を確認)' },
    { label: 'シェア', value: ga(fmtN(c.shares)), delta: hasGa ? deltaCount(c.shares, p.shares) : null, hint: 'X・LINE・リンクのコピーなど、記事のシェアボタンが押された回数' },
    { label: 'soft CV(LINE・メール)', value: ga(fmtN(c.softCv)), delta: hasGa ? deltaCount(c.softCv, p.softCv) : null, flag: needDim('cv_id', 'cv_stage') || '受け口が未設置(site.ts の NEWSLETTER_URL・LINE_FRIEND_URL)', hint: '再訪問の約束。受け口(LINE・メール)が無いあいだは構造的に0' },
  ]);

  // 5. 収益の手前
  const money = group('収益の手前(送客)', '売上そのものはASP・SUZURIの管理画面(データ取り込み)。ここは「売上の手前の行動」を数えます。', [
    { label: 'SUZURIへの送客', value: ga(fmtN(c.shopClicks)), delta: hasGa ? deltaCount(c.shopClicks, p.shopClicks) : null, flag: needDim('cv_id', 'link_domain'), hint: '記事末のショップ枠とsuzuri.jpへのリンクが押された回数。SUZURIの売上APIは無いので、ここが自動で取れる一番近い数字' },
    { label: 'アフィリエイトのクリック', value: ga(fmtN(c.affiliateClicks)), delta: hasGa ? deltaCount(c.affiliateClicks, p.affiliateClicks) : null, flag: needDim('affiliate_network'), hint: 'ASPのリンクが押された回数。EPC(発生額 ÷ クリック)の分母' },
    { label: '外部リンクのクリック', value: ga(fmtN(c.outboundClicks)), delta: hasGa ? deltaCount(c.outboundClicks, p.outboundClicks) : null, hint: 'メーカー公式などへの送客の総数。将来タイアップの実績になる' },
    { label: 'CV枠のクリック', value: ga(fmtN(c.cvClicks)), delta: hasGa ? deltaCount(c.cvClicks, p.cvClicks) : null, hint: '記事末のCV枠(ショップ・問い合わせ・LINE・メール)が押された回数の合計' },
  ]);

  // 6. BtoB(媒体資料)
  const b2b = group('BtoB(媒体資料に載せる数字)', '関西のメーカー・自治体・店と組むときに聞かれる数字。確定値だけを載せます(GA4は2日前まで)。', [
    { label: '関西の読者の割合', value: ga(fmtP(c.kansaiShare, 0)), delta: hasGa ? deltaRate(c.kansaiShare, p.kansaiShare) : null, hint: '大阪・兵庫・京都・奈良・滋賀・和歌山からのユーザーの割合。関西の山のメディアであることの証拠' },
    { label: 'スマホの割合', value: ga(fmtP(c.mobileShare, 0)), delta: hasGa ? deltaRate(c.mobileShare, p.mobileShare) : null, hint: '山に向かう前・山の上で読まれているか' },
    { label: `ユーザー(${c.usersWindow}日)`, value: ga(fmtN(c.users)), hint: '媒体資料の「月間ユーザー」は28日で見る' },
    { label: 'ページビュー', value: ga(fmtN(c.pv)), hint: '媒体資料の「月間PV」は28日で見る' },
  ]);

  // 推移
  const trends = `<section class="panel"><h2 class="panel__title">日別の推移</h2>
    <div class="bi-charts">
      ${lineChart('impressions', '検索の表示回数(Search Console)', d, 'gsc.impressions', '回')}
      ${lineChart('users', 'ユーザー(GA4・日別)', d, 'ga4.users', '人')}
      ${lineChart('clicks', '検索クリック(Search Console)', d, 'gsc.clicks', '回')}
      ${lineChart('ai', 'AIからの流入(GA4)', d, 'ga4.ai_sessions', 'セッション')}
    </div>
    <p class="note">Search Consoleは直近2〜3日、GA4は昨日の分が速報(あとで値が変わる)。Search Consoleの日付は太平洋時間なので、GA4と日別では突き合わせない。</p>
  </section>`;

  // 流入
  const inflow = `<section class="bi-two">
    <div class="panel"><h2 class="panel__title">流入チャネル(セッション)</h2>${bars(d.channels, { label: (s) => CHANNEL_JA[s] ?? s })}</div>
    <div class="panel"><h2 class="panel__title">AIからの流入(参照元)</h2>${bars(d.aiSources, { empty: 'まだありません。1件でも出たら、どの記事に来たかをSEO部が見ます(LLMO)。' })}
      <h3 class="bi-h3">参照元の上位</h3>${bars(d.sources.slice(0, 8))}</div>
  </section>`;

  // ページ
  const pageRows = d.pages
    .slice(0, 40)
    .map((x) => {
      const rr = ratio(x.reads, x.pv);
      return `<tr>
        <td class="bi-path">${x.article ? '<span class="chip">記事</span> ' : ''}<a href="https://yamato-outdoor.com${esc(x.path)}" target="_blank" rel="noopener">${esc(x.path)}</a></td>
        <td class="num">${fmtN(x.pv)}</td><td class="num">${x.pv >= 30 ? fmtP(rr, 0) : x.pv ? `<span class="note">${fmtP(rr, 0)}</span>` : '—'}</td>
        <td class="num">${fmtN(x.related)}</td><td class="num">${fmtN(x.cv + x.outbound)}</td>
        <td class="num">${fmtN(x.gscImpressions)}</td><td class="num">${fmtN(x.gscClicks)}</td><td class="num">${x.gscPosition ?? '—'}</td>
      </tr>`;
    })
    .join('');
  const pages = `<section class="panel"><h2 class="panel__title">ページ別(GA4 × Search Console)</h2>
    <p class="note">検索には出ているのにPVが0のページは、インデックスはされているが選ばれていない(タイトル・順位)。PV30未満の読了率は薄い色(母数不足)。</p>
    <div class="table-wrap"><table class="bi-table"><thead><tr><th>ページ</th><th class="num">PV</th><th class="num">読了率</th><th class="num">関連記事</th><th class="num">送客</th><th class="num">検索表示</th><th class="num">検索クリック</th><th class="num">平均順位</th></tr></thead>
    <tbody>${pageRows || '<tr><td colspan="8" class="note">データがありません</td></tr>'}</tbody></table></div></section>`;

  // クエリ
  const qRows = d.queries
    .slice(0, 50)
    .map(
      (q) => `<tr class="${q.position != null && q.position > 10 && q.position <= 20 ? 'bi-row--striking' : ''}">
        <td>${q.brand ? '<span class="chip chip--real">指名</span> ' : ''}${esc(q.query)}</td>
        <td class="num">${fmtN(q.clicks)}</td><td class="num">${fmtN(q.impressions)}</td><td class="num">${fmtP(ratio(q.clicks, q.impressions))}</td><td class="num">${q.position ?? '—'}</td>
        <td class="note">${esc(q.firstSeen?.slice(5).replace('-', '/') ?? '')}</td></tr>`,
    )
    .join('');
  const queries = `<section class="panel"><h2 class="panel__title">検索クエリ(Search Console)</h2>
    <p class="note">黄色の行は平均11〜20位(あと少しで1ページ目)。「初出」はこの期間で最初に表示された日。</p>
    <div class="table-wrap"><table class="bi-table"><thead><tr><th>クエリ</th><th class="num">クリック</th><th class="num">表示</th><th class="num">CTR</th><th class="num">平均順位</th><th>初出</th></tr></thead>
    <tbody>${qRows || '<tr><td colspan="6" class="note">データがありません</td></tr>'}</tbody></table></div></section>`;

  // 地域・デバイス・送客の内訳
  const breakdowns = `<section class="bi-two">
    <div class="panel"><h2 class="panel__title">地域(ユーザー・日別の合計)</h2>${bars(d.regions, { label: regionLabel })}</div>
    <div class="panel"><h2 class="panel__title">デバイス</h2>${bars(d.devices, { label: (s) => ({ mobile: 'スマホ', desktop: 'PC', tablet: 'タブレット' })[s] ?? s })}
      <h3 class="bi-h3">送客先(外部リンク)</h3>${bars(d.outbound.map((r) => ({ ...r, dim: r.dim.split('|')[0] || r.dim })), { empty: d.customDims && !custom.has('link_domain') ? 'カスタムディメンション link_domain が未登録のため内訳なし' : 'まだありません' })}</div>
  </section>`;

  // 媒体資料にそのまま貼る文
  const kit = `媒体資料の数字(${d.range.from}〜${d.range.to}・GA4/Search Console)
・ユーザー(${c.usersWindow}日):${fmtN(c.users)}人
・ページビュー:${fmtN(c.pv)}
・関西の読者の割合:${fmtP(c.kansaiShare, 0)}
・スマホの割合:${fmtP(c.mobileShare, 0)}
・検索の表示回数:${fmtN(c.impressions)}回(クエリ${fmtN(qs.count)}種類)
・エンゲージメント率:${fmtP(engRate)}`;
  const media = `<section class="panel"><h2 class="panel__title">媒体資料用(コピーして使う)</h2>
    <pre class="bi-kit" data-kit>${esc(kit)}</pre>
    <button class="btn" type="button" data-copy-kit>コピー</button>
    <span class="note">期間を28日にして、2日前までの確定値で出すこと(PR・パートナーシップ部のルール)。</span></section>`;

  return stage0 + trends + reach + engage + recall + money + inflow + b2b + pages + queries + breakdowns + media;
}
