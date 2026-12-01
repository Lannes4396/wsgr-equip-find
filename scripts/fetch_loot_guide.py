#!/usr/bin/env python3
"""从另存的 NGA 帖子页里抽出战利品商店兑换指南。

NGA 对访客返回 403，脚本不联网：把帖子页另存成 html 后用 --input 指过来。
楼层正文是 <span class="... postcontent ubbcode" id="postcontent_xxx">，内部还嵌
span/div/table，必须按标签栈闭合；早先"遇到 span 结束就收尾"的写法会把整楼读空。

用法
    python scripts/fetch_loot_guide.py --input "<另存的帖子页.html>" --out .tmp/loot/guide.json
"""
import argparse
import json
import re
from html.parser import HTMLParser

VOID = {"br", "img", "hr", "input", "meta", "link", "area", "base", "col", "embed", "source", "wbr"}
TIER_RE = re.compile(r"第([一二三])档\(Tier\s*([123])\)?([^\n]*)")
TIER_HEAD = re.compile(r"^第[一二三四五]档\(Tier\s*([1-5])\)[^\n]*$")
KEYS = ("类型", "属性", "价格", "说明")


class PostParser(HTMLParser):
    """按楼层收集正文文本与表格单元格。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.posts = []
        self.stack = []

    def handle_starttag(self, tag, attrs):
        if tag in VOID:
            if tag == "br":
                self._text("\n")
            return
        attr = dict(attrs)
        role, payload = "plain", None
        if "postcontent" in attr.get("class", ""):
            self.posts.append({"id": attr.get("id", ""), "text": [], "tables": []})
            role, payload = "post", self.posts[-1]
        elif tag in ("script", "style"):
            role = "skip"
        elif self._post() is not None:
            if tag == "table":
                self._post()["tables"].append([])
                role, payload = "table", self._post()["tables"][-1]
            elif tag == "tr":
                role, payload = "row", []
            elif tag in ("td", "th"):
                role, payload = "cell", []
        self.stack.append((tag, role, payload))
        if role == "plain" and tag in ("p", "div", "li", "tr"):
            self._text("\n")
        if role == "row":
            self._text("\n")

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] != tag:
                continue
            while len(self.stack) > i:
                _, role, payload = self.stack.pop()
                if role == "cell":
                    for j in range(len(self.stack) - 1, -1, -1):
                        if self.stack[j][1] == "row":
                            self.stack[j][2].append(squeeze("".join(payload)))
                            break
                elif role == "row" and payload:
                    for j in range(len(self.stack) - 1, -1, -1):
                        if self.stack[j][1] == "table":
                            self.stack[j][2].append(payload)
                            break
            return

    def handle_data(self, data):
        if any(role == "skip" for _, role, _ in self.stack):
            return
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][1] == "cell":
                self.stack[i][2].append(data)
                break
        self._text(data)

    def _post(self):
        for _, role, payload in reversed(self.stack):
            if role == "post":
                return payload
        return None

    def _text(self, s):
        post = self._post()
        if post is not None:
            post["text"].append(s)


def squeeze(s):
    return re.sub(r"[ \t\u00a0\u3000]+", " ", s).strip()


def tidy(chunks):
    s = squeeze("".join(chunks))
    return re.sub(r"\n[ ]*\n+", "\n", s).strip()


def tier_of(plain):
    m = TIER_RE.search(plain)
    if not m:
        return None
    label = f"T{m.group(2)}"
    tail = m.group(3)
    if "Part 1" in tail:
        label += " Part 1"
    elif "Part 2" in tail:
        label += " Part 2"
    elif "条件" in tail:
        label += " 有条件"
    return label


def tier_notes(posts):
    """每个档位下面都有一句判断标准，tooltip 里要说清这一档是怎么划的。"""
    notes = {}
    conditional = ""
    for post in posts:
        rows = [line.strip() for line in tidy(post["text"]).split("\n") if line.strip()]
        for i, line in enumerate(rows):
            head = TIER_HEAD.match(line)
            if head and i + 1 < len(rows) and rows[i + 1].startswith("大概符合以下条件"):
                notes[f"T{head.group(1)}"] = rows[i + 1].rstrip("。；; ")
            if line.startswith("这一部分的装备") and not conditional:
                conditional = line.rstrip("。；; ")
    if conditional and "T2" in notes:
        notes["T2 有条件"] = f"{notes['T2']}；{conditional}"
    return {key: notes[key] for key in ("T1", "T2", "T3", "T2 有条件") if key in notes}


def parse_item(table):
    """一件装备一张四行表：名称是在带方括号的首格，其余按关键字定位下一个单元格。

    早先按 cells[i], cells[i+1] 成对取值，首格为空的行（['', '属性', ...]）会被整行漏掉。
    """
    name = None
    fields = {}
    for row in table:
        for i, cell in enumerate(row):
            if name is None and i == 0 and cell.startswith("[") and cell.endswith("]"):
                name = cell[1:-1].strip()
                continue
            if cell in KEYS and i + 1 < len(row):
                fields.setdefault(cell, row[i + 1].strip())
    if not name:
        return None
    price_text = fields.get("价格", "")
    m = re.match(r"(\d+)\s*[x×]\s*(\d+)", price_text)
    return {
        "name": name,
        "type": fields.get("类型", ""),
        "stats": fields.get("属性", ""),
        "priceText": price_text,
        "price": int(m.group(1)) if m else None,
        "limit": int(m.group(2)) if m else None,
        "comment": "" if fields.get("说明", "") == "-" else fields.get("说明", "").strip(),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True, help="另存的 NGA 帖子页（gb18030）")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    raw = open(args.input, "rb").read().decode("gb18030")
    parser = PostParser()
    parser.feed(raw)

    rows = []
    for index, post in enumerate(parser.posts):
        tier = tier_of(tidy(post["text"]))
        if not tier:
            continue
        for table in post["tables"]:
            item = parse_item(table)
            if item:
                item["tier"] = tier
                item["floor"] = index + 1
                rows.append(item)

    doc = {"tiers": tier_notes(parser.posts), "items": rows}
    with open(args.out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write("\n")

    tiers = {}
    for row in rows:
        tiers[row["tier"]] = tiers.get(row["tier"], 0) + 1
    print(f"楼层 {len(parser.posts)}，条目 {len(rows)}")
    for tier, count in tiers.items():
        print(f"  {tier}: {count}")


if __name__ == "__main__":
    main()
