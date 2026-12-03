"""AIっぽい文章の候補を洗い出す(判定は人とClaudeが行う。ここでは候補を出すだけ)。

YAMATO OUTDOORの記事(本文は**です・ます調**。2026-12-04 CEOの方針で常体から切り替え)向け。
CEOが本業のSEO記事で使っている「seo-text-humanize」のチェックを、HTML(contentHtml)と article.json でも読めるようにしたもの。

使い方:
  python3 -I .claude/skills/yamato-humanize/check_ai_text.py 原稿.html        # HTML(contentHtml)
  python3 -I .claude/skills/yamato-humanize/check_ai_text.py 原稿.md          # Markdown / テキスト
  python3 -I .claude/skills/yamato-humanize/check_ai_text.py article.json     # write-article の article.json(html を読む)
  末尾に --json を付けると機械処理用の出力になる

見るもの:
  short    : 短い文(24字未満)が同じ段落で2つ以上続く/長い文の直後に短い言い切りが来る(畳みかけ)
  plain    : です・ます調の段落の中にある常体の言い切り(〜する。〜ない。〜だ。)
  taigen   : 体言止め(名詞で終わる文)。見出し直後の問いかけ・表・箇条書き以外の本文では使わない
  para_long: PCで4行(全角約140字)を超える段落(話の切れ目で改行する)
  same_end : 同じ文末(〜ます。〜ます。〜ます。)が3文続く
  noun_lead: 段落の頭が「名詞、名詞、名詞。」の羅列+体言止め
  recap    : 「これが〜です」「〜からです。」など、短く切ったあとの指し示し・理由の後付け
  phrase   : 決まり文句(予告・総括・大げさな表現・直訳調・こなれない言葉・否定の対比)
  double_node: 1文に「〜ので」が2回
  noun_list: 「〜を。」で終わる体言止めの羅列
"""
import html as htmllib
import json
import re
import sys

PHRASES = {
    "予告・総括": ["重要なのは", "本章では", "本記事では", "本稿では", "この記事では", "まとめると", "要するに", "結論から言うと",
                "ここで押さえておきたい", "以下で詳しく", "次のようになります", "整理すると", "ポイントは", "見ていきましょう",
                "解説します", "紹介します", "ここがポイント"],
    "抽象・大げさ": ["正面から向き合", "深く掘り下げ", "不可欠です", "欠かせません", "鍵となります", "カギとなります", "遠い未来の話ではありません",
                 "新たな時代", "大きな転換点", "本質的な", "真価を発揮", "一線を画", "求められています", "決定的な", "なのです。", "のです。",
                 "最強", "保存版", "初心者必見", "完全ガイド", "徹底解説"],
    "言葉の選び方": ["そのまま使", "そのまま取り込", "の側は", "の側で", "で持てる", "を持てる", "ようになりました", "の両方です", "しましょう"],
    "否定の対比・飾り": ["という話ではなく", "ことではなく", "だからこそ", "から変わる"],
    "内輪の言葉": ["要確認", "確認中", "まとめ：", "まとめ:"],
    "CEOが不自然とした語": ["で足りる", "で足りま", "だけで足り", "で足りるか", "で止まる"],
    "直訳調": ["を提供します", "を可能にします", "を実現します", "静かに", "をもたらします", "意味を持つ", "が生まれ", "に寄与します"],
}
RECAP = re.compile(r"^(これが|それが|そこが|ここが|それだけ|そこで必要|だからこそ|だから、)|からです。$|のです。$|なのです。$")
PLAIN_END = re.compile(r"(る|い|た|う|く|す|つ|ぬ|む|ぶ|ぐ|ない|なる|できる|だ|である|だろう)。$")
POLITE_END = re.compile(r"(です|ます|ました|ません|でした|でしょう|ください|ませんか|ですね|ですか|ますか)[。？]$")
TAIGEN_END = re.compile(r"[一-鿿゠-ヿA-Za-z0-9)）]。$")
SKIP_START = ("#", "|", "【", "・", "※", "-", "*", ">")


def html_to_paragraphs(src):
    """contentHtml を段落のテキストに分ける。見出し・表・出典の行・箇条書き・図のキャプションは外す"""
    src = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", src, flags=re.S | re.I)
    src = re.sub(r"<(h[1-6]|table|figure|ul|ol)[^>]*>.*?</\1>", "\n", src, flags=re.S | re.I)
    src = re.sub(r'<p class="(source|pr-notice)"[^>]*>.*?</p>', "\n", src, flags=re.S | re.I)
    src = re.sub(r"</?(p|li|div|br)[^>]*>", "\n", src, flags=re.I)
    src = re.sub(r"<[^>]+>", "", src)
    src = htmllib.unescape(src)
    pars = [p.strip() for p in src.split("\n") if p.strip()]
    return [p for p in pars if not (p.startswith("【") and p.endswith("】"))]


def sentences(par):
    par = re.sub(r"【[^】]*】", "", par)
    return [s.strip() for s in re.split(r"(?<=[。？！])", par) if s.strip()]


def check_paragraph(par):
    hits = []
    ss = sentences(par)
    if not ss or par.startswith(SKIP_START) or re.match(r"^\d+\.", par) or len(par) < 12:
        return hits
    plain_len = len(re.sub(r"【[^】]*】", "", par))
    if plain_len > 140:
        hits.append(("para_long", f"{plain_len}字:{par[:40]}…"))
    for i, s in enumerate(ss):
        n = len(s)
        prev_long = i > 0 and len(ss[i - 1]) >= 40
        next_short = i + 1 < len(ss) and len(ss[i + 1]) < 24
        if n < 24 and (next_short or prev_long or (i == len(ss) - 1 and len(ss) >= 3)):
            hits.append(("short", s))
        if PLAIN_END.search(s) and not POLITE_END.search(s) and not s.endswith(("と。", "か。")):
            hits.append(("plain", s))
        elif TAIGEN_END.search(s) and not POLITE_END.search(s):
            hits.append(("taigen", s))
        if len(re.findall(r"ので(?!は)", s)) >= 2:
            hits.append(("double_node", s))
        if s.endswith("を。"):
            hits.append(("noun_list", s))
        if len(s) < 30 and RECAP.search(s):
            hits.append(("recap", s))
    ends = [s[-4:] for s in ss]
    for i in range(len(ends) - 2):
        if ends[i] == ends[i + 1] == ends[i + 2]:
            hits.append(("same_end", "／".join(ss[i:i + 3])))
            break
    m = re.match(r"^([^。、]{1,8}、){2,}[^。、]{1,10}。", par)
    if m:
        hits.append(("noun_lead", m.group(0)))
    for cat, words in PHRASES.items():
        for w in words:
            if w in par:
                hits.append(("phrase:" + cat, w))
    return hits


def load(path):
    text = open(path, encoding="utf-8").read()
    if path.endswith(".json"):
        data = json.loads(text)
        text = (data.get("article") or data).get("html", "") or (data.get("article") or data).get("contentHtml", "")
        return html_to_paragraphs(text)
    if path.endswith((".html", ".htm")) or re.search(r"<p[ >]", text):
        return html_to_paragraphs(text)
    return [p.strip() for p in re.split(r"\n\s*\n|\n", text) if p.strip()]


def main():
    path = sys.argv[1]
    pars = load(path)
    out = []
    for i, p in enumerate(pars):
        for kind, s in check_paragraph(p):
            out.append({"para": i + 1, "kind": kind, "text": s, "paragraph": p[:60]})
    if "--json" in sys.argv:
        print(json.dumps(out, ensure_ascii=False, indent=1))
        return
    for h in out:
        print(f"[{h['kind']}] 段落{h['para']}: {h['text']}")
    counts = {}
    for h in out:
        k = h["kind"].split(":")[0]
        counts[k] = counts.get(k, 0) + 1
    print(f"\n候補 {len(out)} 件 {counts}(候補なので、段落で1か所の強調や見出し直後の問いかけは残してよい。plain と taigen は原則0にする)")


if __name__ == "__main__":
    main()
