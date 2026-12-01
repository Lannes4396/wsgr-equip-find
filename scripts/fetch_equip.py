#!/usr/bin/env python3
"""抓舰R百科的装备数据，生成网页用的 resources/equip.json。

只依赖标准库。数据来自三处公开接口：
  模块:数据库/装备   数值、装备特效原文（desc）、简介（desc2）、废弃资源
  模块:数据库/舰娘   各舰的 eq1..eq4，反查「哪些船自带这件装备」，比模板文案精确
  Category:装备 各页   {{装备}} 模板里的开发时间、获得方式、备注

战利品商店的价格与兑换评价只有 NGA 指南里有，那个站对访客 403，脚本不联网抓，
用 --guide 指向上一步另存并解析好的 guide.json（见 scripts/fetch_loot_guide.py）。

用法
    python scripts/fetch_equip.py --out resources/equip.json --cache .tmp/equip_cache \\
        --guide .tmp/loot/guide.json
缓存目录里存着原始响应，重复跑不联网；要重新拉数据加 --refresh。
"""
import argparse
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://www.zjsnrwiki.com/api.php"
USER_AGENT = "WSGREquip-data/1.0 (local build; equipment lookup)"
CATEGORY = "Category:装备"
MODULE_EQUIP = "模块:数据库/装备"
MODULE_SHIP = "模块:数据库/舰娘"

TYPES = {
    1: "中型主炮(潜)", 2: "副炮", 3: "鱼雷(通用)", 4: "鱼雷机", 5: "战斗机", 6: "轰炸机", 7: "侦察机",
    8: "雷达(通用)", 9: "强化部件", 10: "炮弹", 11: "防空炮", 12: "特殊潜艇", 13: "修理员",
    14: "反潜装备", 15: "大型主炮", 16: "中型主炮(重)", 17: "中型主炮(轻)", 18: "小型主炮",
    19: "鱼雷(潜艇)", 20: "雷达(声纳)", 21: "发射器(反舰)", 22: "发射器(防空)", 23: "导弹(反舰)",
    24: "导弹(防空)", 25: "导弹(远程反舰)", 26: "战斗机(VTOL)", 27: "轰炸机(VTOL)", 28: "鱼雷机(VTOL)",
}

# 键顺序按游戏内图鉴的排法，界面照这个顺序渲染
STAT_ORDER = ["火力", "装甲", "鱼雷", "对空", "轰炸", "索敌", "对潜", "命中", "回避", "幸运", "拦截", "突防", "射程"]
ATTRS = [("atk", "火力"), ("def", "装甲"), ("tpd", "鱼雷"), ("aa", "对空"), ("bomb", "轰炸"),
         ("rec", "索敌"), ("as", "对潜"), ("acc", "命中"), ("eva", "回避"), ("luck", "幸运"),
         ("mTmd", "拦截"), ("mHit", "突防")]
RANGE = {0: "无", 1: "短", 2: "中", 3: "长", 4: "超长"}

BR = re.compile(r"<br\s*/?>")
# 对空补正/对空倍率/铝耗本来混在特效原文里，抽成独立字段
DERIVED = (
    (re.compile(r"^对空补正\s*(\d+(?:\.\d+)?)%$"), "aac"),
    (re.compile(r"^对空倍率\s*(\d+(?:\.\d+)?)$"), "aaRate"),
    (re.compile(r"^铝耗\s*(\d+)$"), "baux"),
)
# 特效里出现这些词就打个标签，供筛选
TAGS = [
    ("护甲穿透", "护甲穿透"), ("攻击上限", "攻击上限"), ("制空", "制空值"), ("暴击", "暴击率"),
    ("命中", "命中率"), ("回避", "回避率"), ("威力", "攻击威力"), ("伤害", "额外伤害"),
    ("经验", "获得经验"), ("远征", "远征资源"), ("仅限", "仅限装备"),
]
# 指南写的是楼层的档位字样
TIERS = {
    "T1": {"tier": "T1"},
    "T2 Part 1": {"tier": "T2", "part": 1},
    "T2 有条件": {"tier": "T2", "part": 2, "conditional": True},
    "T3 Part 1": {"tier": "T3", "part": 1},
    "T3 Part 2": {"tier": "T3", "part": 2},
}
# 指南沿用旧译名，wiki 页名改过
ALIASES = {"18英寸超重穿甲弹(Mark8)": "18英寸超重穿甲弹"}
TIME_TOKEN = re.compile(r"^\d{1,2}:\d{2}(?::\d{2})?$")
# 特别船坞是自带、开发、战利品之外的第四种来源，文案里带着项目名（也就是那条船）
DOCK_PROJECT = re.compile(r"特别船坞的?(.{1,24}?)项目")
DOCK_SHIP_HINT = re.compile(r"[（(][^（）()]{1,12}[）)]$")
# 战利品商店页按「限制拥有 / 限制兑换 / 可兑换多件」分区，限购含义只能从这里分清
SHOP_PAGE = "战利品与功勋/战利品商店装备分类"
SHOP_HEAD = re.compile(r"^\|\-(.+?)\s*=\s*$")
SHOP_NAME = re.compile(r"\[\[(?!File:)([^\[\]|]+)(?:\|[^\[\]]*)?\]\]")
SHOP_CAP = re.compile(r"限制(?:兑换|拥有)\s*(\d+)\s*件")

_template_cache = {}


def http_get(url, wait=2.0):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                body = response.read().decode("utf-8")
            time.sleep(wait)
            return body
        except urllib.error.HTTPError as error:
            if error.code in (429, 503) and attempt < 2:
                time.sleep(10 * (attempt + 1))
                continue
            raise
    raise RuntimeError(f"取不到 {url}")


def api(**params):
    params.update({"format": "json", "formatversion": "2"})
    return json.loads(http_get(f"{API}?{urllib.parse.urlencode(params)}"))


def cached(cache_dir, name, producer, refresh):
    path = Path(cache_dir) / name
    if path.exists() and not refresh:
        return json.loads(path.read_text(encoding="utf-8"))
    data = producer()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


def module_text(title):
    data = api(action="query", prop="revisions", rvslots="main", rvprop="content", titles=title)
    page = data["query"]["pages"][0]
    if "revisions" not in page:
        raise RuntimeError(f"取不到 {title}")
    return page["revisions"][0]["slots"]["main"]["content"]


def equip_pages():
    titles, params = [], {}
    while True:
        data = api(action="query", list="categorymembers", cmtitle=CATEGORY, cmlimit="500",
                   cmnamespace="0", **params)
        titles += [m["title"] for m in data["query"]["categorymembers"]]
        if "continue" not in data:
            break
        params = data["continue"]
    pages = {}
    for start in range(0, len(titles), 50):
        batch = titles[start:start + 50]
        data = api(action="query", prop="revisions", rvslots="main", rvprop="content",
                   titles="|".join(batch))
        for page in data["query"]["pages"]:
            revision = page.get("revisions")
            if revision:
                pages[page["title"]] = revision[0]["slots"]["main"]["content"]
    return pages


def split_top(body, depth=0, quote=None):
    """按顶层逗号切分 Lua 表体，跳过字符串与嵌套表。"""
    parts, current, i = [], [], 0
    while i < len(body):
        ch = body[i]
        if quote:
            current.append(ch)
            if ch == "\\" and i + 1 < len(body):
                current.append(body[i + 1])
                i += 2
                continue
            if ch == quote:
                quote = None
        elif ch in "'\"":
            quote = ch
            current.append(ch)
        elif ch == "{":
            depth += 1
            current.append(ch)
        elif ch == "}":
            depth -= 1
            current.append(ch)
        elif ch == "," and depth == 0:
            parts.append("".join(current))
            current = []
        else:
            current.append(ch)
        i += 1
    if "".join(current).strip():
        parts.append("".join(current))
    return parts


def parse_scalar(raw):
    raw = raw.strip()
    if raw.startswith("{"):
        return [parse_scalar(part) for part in split_top(raw[1:-1]) if part.strip()]
    if raw[:1] in ("'", '"'):
        return raw[1:-1].replace("\\'", "'").replace('\\"', '"')
    if re.fullmatch(r"-?\d+", raw):
        return int(raw)
    return raw


def parse_lua_table(source, pattern):
    out = {}
    for match in re.finditer(pattern, source):
        i, depth = match.end() - 1, 0
        quote = None
        while i < len(source):
            ch = source[i]
            if quote:
                if ch == "\\":
                    i += 2
                    continue
                if ch == quote:
                    quote = None
            elif ch in "'\"":
                quote = ch
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    break
            i += 1
        record = {}
        for part in split_top(source[match.end():i]):
            if "=" not in part:
                continue
            key, value = part.split("=", 1)
            record[key.strip()] = parse_scalar(value)
        out[match.group(1)] = record
    return out


def split_template(body):
    """按顶层竖线切 {{装备}} 的参数，跳过 [[a|b]] 与嵌套模板。"""
    parts, current, i = [], [], 0
    link = template = 0
    while i < len(body):
        two = body[i:i + 2]
        if two == "[[":
            link += 1
            current.append(two)
            i += 2
            continue
        if two == "]]":
            link -= 1
            current.append(two)
            i += 2
            continue
        if two == "{{":
            template += 1
            current.append(two)
            i += 2
            continue
        if two == "}}":
            template -= 1
            current.append(two)
            i += 2
            continue
        if body[i] == "|" and link == 0 and template == 0:
            parts.append("".join(current))
            current = []
            i += 1
            continue
        current.append(body[i])
        i += 1
    parts.append("".join(current))
    return parts


def parse_template(text):
    match = re.search(r"\{\{装备\s*\|", text)
    if not match:
        return None
    depth, i = 0, match.start()
    while i < len(text):
        two = text[i:i + 2]
        if two == "{{":
            depth += 1
            i += 2
            continue
        if two == "}}":
            depth -= 1
            i += 2
            if depth == 0:
                break
            continue
        i += 1
    body = text[match.end():i - 2]
    fields = {}
    for part in split_template(body):
        if "=" not in part:
            continue
        key, value = part.split("=", 1)
        fields[key.strip()] = value.strip()
    return fields


def strip_wiki(text):
    """去 wikitext 标记。相邻链接会粘成「甲乙丙」，先补顿号。"""
    text = re.sub(r"\]\]\s*\[\[", "、", text or "")
    text = re.sub(r"\[\[[^\]|]*\|([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"\[\[([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"<nowiki\s*/?>", "", text, flags=re.I)
    text = text.replace("'''", "").replace("''", "")
    text = re.sub(r"[ \t\u3000]+", " ", text)
    return text.strip(" ；、\n")


def lines(text):
    return [line for line in (strip_wiki(chunk) for chunk in BR.split(text or "")) if line]


def number(text):
    return int(text) if float(text).is_integer() else float(text)


def norm_time(text):
    """开发时间统一成 H:MM:SS，不可开发返回空串。"""
    text = (text or "").strip()
    if not text or text == "不可开发":
        return ""
    match = re.fullmatch(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", text)
    if not match:
        return text
    return f"{int(match.group(1))}:{match.group(2)}:{match.group(3) or '00'}"


def norm_name(name):
    return name.replace("（", "(").replace("）", ")").replace(" ", "").replace("\u3000", "").lower()


def loose_name(name):
    return norm_name(name).replace("连", "联").replace("-", "").replace("－", "")


def parse_shop_page(text):
    """把商店页的分区标题与逐行说明翻成「限拥有 1 件 / 限制兑换 2 件」。

    「限制拥有」算总数，活动里拿到过就不能再换；「限制兑换」只管兑换次数，
    两者写在界面上要分开，不能都缩成 ×N。
    """
    limits = {}
    kind, cap = None, None
    for line in text.split("\n"):
        head = SHOP_HEAD.match(line.strip())
        if head:
            title = head.group(1)
            if "限制拥有" in title:
                kind = "拥有"
            elif "限制兑换" in title or "可兑换" in title:
                kind = "兑换"
            else:
                kind = None
            found = SHOP_CAP.search(title)
            cap = int(found.group(1)) if found else None
            continue
        if kind is None:
            continue
        found = SHOP_NAME.search(line)
        if not found:
            continue
        own = SHOP_CAP.search(line)
        limits[page_name(found.group(1).strip())] = {
            "kind": kind,
            "cap": int(own.group(1)) if own else cap,
        }
    return limits


# 商店页写国名全称（英国…），游戏里写字母（E国…），两边得先对齐
COUNTRIES = {"U": "美国", "E": "英国", "J": "日本", "G": "德国", "F": "法国",
             "S": "苏联", "I": "意大利", "C": "中国"}


def page_name(name):
    text = re.sub(r"^([UEGJFSIC])国", lambda found: COUNTRIES[found.group(1)], name)
    return loose_name(text)


def dev_threshold(scrap):
    """开发阈值 = 废弃资源 ×10，某一项为 0 时按 10 计。"""
    return [value * 10 if value else 10 for value in scrap]


def own_ships_from_ships(ships):
    """舰娘库里 eq1..eq4 指向的装备名 → 自带它的舰名。"""
    order = {ship["index"]: name for name, ship in ships.items() if isinstance(ship.get("index"), int)}
    own = {}
    for name, ship in ships.items():
        index = ship.get("index")
        if not isinstance(index, int):
            continue
        label = name
        if 1000 < index < 2000:
            base = order.get(index - 1000)
            if base:
                label = f"{base}·改"
        seen = set()
        for slot in ("eq1", "eq2", "eq3", "eq4"):
            equip = ship.get(slot)
            if not isinstance(equip, str) or equip in ("无", "") or equip in seen:
                continue
            seen.add(equip)
            own.setdefault(equip, []).append(label)
    return own


def ship_lookup(ships):
    """舰名 → 舰娘库里的正式名。带舷号的同名舰（皇家方舟(R09)）与不带舷号的写法都收。"""
    alias = {}
    for name, ship in ships.items():
        if not isinstance(ship.get("index"), int):
            continue
        alias.setdefault(name, name)
        base = re.sub(r"[（(][^）)]*[）)]$", "", name)
        if base and base not in alias:
            alias[base] = name
    return alias


def ships_from_activity(token, alias):
    """`企业（中间岛战役Ex-5通关奖励）自带` 这类活动限时自带，舰娘库的槽位里没有。

    显示沿用模板里的舰名，只用舰娘库确认它确实是条船，避免把「吹雪型、晓型&改驱逐舰自带」当成舰名。
    """
    if token in alias:
        return [token]
    found = []
    for name in re.findall(r"([^（）()、，,；;&]+)[（(][^（）()]*(?:通关|奖励)[^（）()]*[）)]", token):
        name = name.strip()
        if name in alias and name not in found:
            found.append(name)
    return found


def build(args):
    root = Path(__file__).resolve().parent.parent
    cache = Path(args.cache) if args.cache.startswith(("\\", "/")) or ":" in args.cache else root / args.cache
    equip_source = cached(cache, "equip.lua", lambda: module_text(MODULE_EQUIP), args.refresh)
    ship_source = cached(cache, "ships.lua", lambda: module_text(MODULE_SHIP), args.refresh)
    pages = cached(cache, "pages.json", equip_pages, args.refresh)
    rights = cached(cache, "rights.json", lambda: api(action="query", meta="siteinfo", siprop="rightsinfo"),
                    args.refresh)
    shop_wikitext = cached(cache, "shop_page.json",
                           lambda: api(action="parse", page=SHOP_PAGE, prop="wikitext"),
                           args.refresh)
    shop_limits = parse_shop_page(shop_wikitext.get("parse", {}).get("wikitext", ""))

    equips = parse_lua_table(equip_source, r"equipts\['([^']+)'\]\s*=\s*\{")
    ships = parse_lua_table(ship_source, r"ships\['([^']+)'\]\s*=\s*\{")
    own = own_ships_from_ships(ships)
    alias = ship_lookup(ships)

    templates = {}
    for text in pages.values():
        fields = parse_template(text)
        name = (fields or {}).get("装备名称", "").strip()
        if name:
            templates[name] = fields

    guide = {}
    tier_notes = {}
    if args.guide:
        guide_path = Path(args.guide) if Path(args.guide).is_absolute() else root / args.guide
        data = json.loads(guide_path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            tier_notes = data.get("tiers", {})
            data = data.get("items", [])
        for row in data:
            guide.setdefault(loose_name(row["name"]), []).append(row)
        for old, new in ALIASES.items():
            rows = guide.pop(loose_name(old), [])
            if rows:
                guide.setdefault(loose_name(new), []).extend(rows)

    items = []
    guide_used = set()
    for name, equip in equips.items():
        index = equip.get("index")
        if not isinstance(index, int) or index <= 0:
            continue
        template = templates.get(name) or {}

        stats = {label: equip[key] for key, label in ATTRS if key in equip}
        if isinstance(equip.get("range"), int):
            stats["射程"] = RANGE.get(equip["range"], str(equip["range"]))

        aac, aa_rate, baux = equip.get("aac"), equip.get("aaRate"), equip.get("baux")
        effects = []
        for line in lines(equip.get("desc")):
            for pattern, key in DERIVED:
                match = pattern.match(line)
                if not match:
                    continue
                value = number(match.group(1))
                if key == "aac":
                    aac = value
                elif key == "aaRate":
                    aa_rate = value
                else:
                    baux = value
                break
            else:
                effects.append(line)

        item = {"index": index, "name": name, "rarity": equip.get("rarity"), "type": equip.get("type")}
        item["typeName"] = TYPES.get(item["type"]) if isinstance(item["type"], int) else None
        if item["typeName"] is None:
            item.pop("typeName")
        if stats:
            item["stats"] = {key: stats[key] for key in STAT_ORDER if key in stats}
        if effects:
            item["effects"] = effects
            tags = [tag for keyword, tag in TAGS if any(keyword in line for line in effects)]
            if tags:
                item["tags"] = tags
        if aac is not None:
            item["aac"] = aac
        if aa_rate is not None:
            item["aaRate"] = aa_rate
        if baux is not None:
            item["baux"] = baux

        dev_time = norm_time(template.get("开发时间"))
        if dev_time:
            item["devTime"] = dev_time
            scrap = [equip.get(key) or 0 for key in ("dFuel", "dAmmo", "dSteel", "dBaux")]
            item["devFormula"] = dev_threshold(scrap)

        own_ships = list(own.get(name, []))
        tokens = []
        raw_obtain = (template.get("其他获得方式") or template.get("获得方式")
                      or template.get("其他方式") or "")
        for line in lines(raw_obtain):
            for token in re.split(r"[；;\n]", line):
                token = token.strip(" 　")
                if not token or token in tokens or TIME_TOKEN.match(token):
                    continue
                tokens.append(token)

        dock = []
        events = []
        for token in tokens:
            if token in ("装备开发", "开发") and dev_time:
                continue
            if "特别船坞" in token:
                found = DOCK_PROJECT.search(token)
                project = found.group(1).strip() if found else ""
                if project:
                    # 项目名后面偶尔带舰种说明，如「不惧(防空导弹驱逐舰)」，显示时只留船名
                    shown = DOCK_SHIP_HINT.sub("", project).strip() or project
                    dock.append({"name": shown, "text": token})
                else:
                    events.append(token)
                continue
            if not (token in alias or "自带" in token):
                events.append(token)
                continue
            # 自带：活动限时自带的舰名只写在模板里，舰娘库的槽位里没有
            for ship in ships_from_activity(token, alias):
                if ship not in own_ships:
                    own_ships.append(ship)
            if not own_ships:
                events.append(token)
                continue
            rest = token.split("自带", 1)[1].strip(" 、，,;") if "自带" in token else ""
            if rest:
                events.append(rest)

        shop_rows = guide.get(loose_name(name)) or []
        if shop_rows:
            guide_used.add(loose_name(name))
            row = shop_rows[0]
            shop = dict(TIERS.get(row["tier"], {"tier": row["tier"]}))
            if row.get("price"):
                shop["price"] = row["price"]
            cap = shop_limits.get(page_name(name)) or shop_limits.get(page_name(row["name"]))
            if cap and cap["kind"]:
                shop["kind"] = cap["kind"]
            if cap and cap["cap"]:
                shop["limit"] = cap["cap"]
            elif row.get("limit"):
                shop["limit"] = row["limit"]
            if row.get("comment"):
                shop["comment"] = row["comment"]
            item["shop"] = shop
            events = [token for token in events if "战利品" not in token]

        if own_ships:
            item["ownShips"] = own_ships
        if dock:
            item["dock"] = dock
        if events:
            item["events"] = events

        note = strip_wiki(BR.sub("；", template.get("备注") or ""))
        if note:
            item["note"] = note
        intro = strip_wiki(BR.sub("；", equip.get("desc2") or ""))
        if intro:
            item["intro"] = intro

        items.append(item)

    items.sort(key=lambda row: row["index"])

    doc = {
        "meta": {
            "sources": [
                {
                    "name": "舰R百科",
                    "url": "https://www.zjsnrwiki.com/",
                    "fields": "数值、装备特效、简介、开发时间、获得方式、备注、自带舰船、战利品商店限购分类",
                    "license": (rights.get("query", {}).get("rightsinfo", {}).get("text")
                                or "知识共享署名-非商业性使用-相同方式共享（CC BY-NC-SA）"),
                    "fetchedAt": time.strftime("%Y-%m-%d"),
                },
                {
                    "name": "NGA《[挖掘机技术组]战利品商店装备兑换指南》",
                    "url": "https://ngabbs.com/read.php?tid=37619560",
                    "fields": "战利品商店档位、价格、限购、兑换说明",
                    "edition": "2026.10 更新",
                    "note": "随版本更新，只收录作者推荐的装备，不是商店全量。",
                    "fetchedAt": time.strftime("%Y-%m-%d"),
                },
            ],
            "licenseNote": "转载与再分发须保留署名与相同方式共享，不得用于商业用途。",
            "statOrder": STAT_ORDER,
            "types": {str(key): value for key, value in sorted(TYPES.items())},
            "devNote": "开发阈值 = 废弃资源 ×10，某一项为 0 时按 10 计。",
            "tiers": tier_notes,
        },
        "items": items,
    }
    leftover = [row["name"] for key, rows in guide.items() if key not in guide_used for row in rows]
    return doc, leftover


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="resources/equip.json")
    ap.add_argument("--cache", default=".tmp/equip_cache")
    ap.add_argument("--guide", default="")
    ap.add_argument("--refresh", action="store_true")
    args = ap.parse_args()

    doc, unmatched = build(args)
    items = doc["items"]
    # 源文件按缩进写，方便直接看和 diff；下发时 sync 脚本会压成一行省流量
    text = json.dumps(doc, ensure_ascii=False, indent=1)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text + "\n", encoding="utf-8", newline="\n")

    def cover(key):
        return sum(1 for item in items if item.get(key))

    indexes = [item["index"] for item in items]
    print(f"装备 {len(items)} 条，id {min(indexes)}..{max(indexes)}，{len(text.encode('utf-8')) / 1024:.0f}KB")
    print(f"  属性 {sum(1 for item in items if item.get('stats'))}，特效 {cover('effects')}，"
          f"标签 {cover('tags')}，对空补正 {cover('aac')}，铝耗 {cover('baux')}")
    print(f"  自带 {cover('ownShips')}，特别船坞 {cover('dock')}，开发 {cover('devTime')}，"
          f"战利品 {cover('shop')}（限购分类 {sum(1 for item in items if (item.get('shop') or {}).get('kind'))}），"
          f"其他途径文案 {cover('events')}，简介 {cover('intro')}，备注 {cover('note')}")
    if args.guide:
        print(f"  指南里没对上装备的 {len(unmatched)} 条（非装备或换了名字）：{'、'.join(unmatched) or '无'}")
    for item in items:
        if item["index"] in (1, 53, 91, 129, 196, 619):
            print("  " + json.dumps(item, ensure_ascii=False)[:300])


if __name__ == "__main__":
    main()
