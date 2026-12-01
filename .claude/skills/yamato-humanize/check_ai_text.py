"""AIっぽい文章の候補を洗い出す(判定は人とClaudeが行う。ここでは候補を出すだけ)。

YAMATO OUTDOORの記事(本文は常体「だ・である」)向け。CEOが本業で使っている
「AI感をなくす」チェックを、常体の記事に合わせて組み直したもの。

使い方:
  python3 -I .claude/skills/yamato-humanize/check_ai_text.py 原稿.html        # HTML(contentHtml)
  python3 -I .claude/skills/yamato-humanize/check_ai_text.py 原稿.md          # Markdown / テキスト
  python3 -I .claude/skills/yamato-humanize/check_ai_text.py article.json     # write-article の article.json(html を読む)
  末尾に --json を付けると機械処理用の出力になる

見るもの:
  para_long: PCで4行(全角約140字)を超える段落(改行して分ける。CEOの指示)
  punchline: 段落の最後に置かれた、短い否定・断定の決めぜりふ(16字以下)
  keitai   : 常体の段落の中に混じった敬体(〜です。〜ます。)
  same_end : 同じ文末が3文続く
  noun_lead: 段落の頭が「名詞、名詞、名詞。」の羅列+体言止め
  recap    : 「これが〜だ」「それが〜だ」「〜からだ。」など、短く切ったあとの指し示し・理由の後付け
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
                "ここで押さえておきたい", "以下で詳しく", "次のようになる", "整理すると", "ポイントは", "見ていこう", "見ていきましょう",
                "解説します", "紹介します"],
    "抽象・大げさ": ["正面から向き合", "深く掘り下げ", "不可欠だ", "欠かせない", "鍵となる", "カギとなる", "遠い未来の話ではない",
                 "新たな時代", "大きな転換点", "本質的な", "真価を発揮", "一線を画", "求められている", "決定的な", "なのだ。", "のである。"],
    "言葉の選び方": ["そのまま使", "そのまま取り込", "の側は", "の側で", "で持てる", "を持てる", "ようになった。", "の両方だ"],
    "否定の対比・飾り": ["という話ではなく", "ことではなく", "だからこそ", "から変わる"],
    "直訳調": ["を提供する", "を可能にする", "を実現する", "静かに", "をもたらす", "意味を持つ", "が生まれ", "に寄与する"],
}
RECAP = re.compile(r"^(これが|それが|そこが|ここが|それだけ|そこで必要|だからこそ|だから、)|からだ。$|のだ。$|なのだ。$")
POLITE_END = re.compile(r"(です|ます|ました|ません|でした|でしょう|ください)[。？]$")
SKIP_START = ("#", "|", "【", "・", "※", "-", "*", ">")


def html_to_paragraphs(src):
    """contentHtml を段落のテキストに分ける。見出し・表・出典の行・目印は外す"""
    src = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", src, flags=re.S | re.I)
    src = re.sub(r"<(h[1-6]|table|figure)[^>]*>.*?</\1>", "\n", src, flags=re.S | re.I)
    src = re.sub(r'<p class="source"[^>]*>.*?</p>', "\n", src, flags=re.S | re.I)
    src = re.sub(r"</?(p|li|div|ul|ol|br)[^>]*>", "\n", src, flags=re.I)
    src = re.sub(r"<[^>]+>", "", src)
    src = htmllib.unescape(src)
    pars = [p.strip() for p in src.split("\n") if p.strip()]
    return [p for p in pars if not (p.startswith("【") and p.endswith("】"))]


def sentences(par):
    par = re.sub(r"【[^】]*】", "", par)  # 体験・実測の目印は文の長さに数えない
    return [s.strip() for s in re.split(r"(?<=[。？！])", par) if s.strip()]


def check_paragraph(par):
    hits = []
    ss = sentences(par)
    if not ss or par.startswith(SKIP_START) or re.match(r"^\d+\.", par) or len(par) < 12:
        return hits
    polite = sum(bool(POLITE_END.search(s)) for s in ss)
    plain_len = len(re.sub(r"【[^】]*】", "", par))
    if plain_len > 140:
        hits.append(("para_long", f"{plain_len}字:{par[:40]}…"))
    for i, s in enumerate(ss):
        # 文は短めでよい(CEOの方針)。段落の最後に置いた短い決めぜりふだけを候補にする
        if i == len(ss) - 1 and len(ss) >= 3 and len(s) <= 16 and re.search(r"(ない|だ|る)。$", s):
            hits.append(("punchline", s))
        if POLITE_END.search(s) and polite < len(ss) / 2:
            hits.append(("keitai", s))
        if len(re.findall(r"ので(?!は)", s)) >= 2:
            hits.append(("double_node", s))
        if s.endswith("を。"):
            hits.append(("noun_list", s))
        if len(s) < 30 and RECAP.search(s):
            hits.append(("recap", s))
    ends = [s[-3:] for s in ss]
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
        text = (data.get("article") or data).get("html", "")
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
        counts[h["kind"].split(":")[0]] = counts.get(h["kind"].split(":")[0], 0) + 1
    print(f"\n候補 {len(out)} 件 {counts}(候補なので、段落で1か所の強調や見出し直後の問いかけは残してよい)")


if __name__ == "__main__":
    main()
