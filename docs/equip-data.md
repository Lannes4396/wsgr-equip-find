# 装备数据的来源与重建

`resources/equip.json` 是网页唯一的装备资料库：图鉴、识别结果里的属性行与获取方式行都从它来。这份文件不随仓库分发（`resources/` 在 `.git/info/exclude`），由 `npm run sync` 校验并下发到 `public/assets/equip.<sha>.json`。

## 1. 结构

    { "meta": { ... }, "items": [ { ... } ] }

`meta`：

| 字段 | 含义 |
| --- | --- |
| `sources` | 每项 `{name, url, fields, license?, edition?, note?, fetchedAt?}` |
| `licenseNote` | 许可证 |
| `statOrder` | 属性显示顺序：火力、装甲、鱼雷、对空、轰炸、索敌、对潜、命中、回避、幸运、拦截、突防、射程 |
| `types` | 装备类型编号到中文名 |
| `devNote` | 开发阈值算法的说明 |
| `tiers` | 战利品兑换优先级 |

`items` 每项按 `index` 对齐游戏内编号：

| 字段 | 含义 |
| --- | --- |
| `index` `name` `rarity` `type` `typeName` | 基础信息 |
| `stats` | 数值属性，键取自 `statOrder`，`射程` 为中文 |
| `effects` | 效果，数据表的 `desc` |
| `tags` | 从 `effects` 提取的关键词：护甲穿透、攻击上限、制空值、暴击率、命中率、回避率、攻击威力、额外伤害、获得经验、远征资源、仅限*装备 |
| `aac` `aaRate` `baux` | 对空补正百分比、对空倍率、铝耗 |
| `devTime` `devFormula` | 开发时长与开发阈值（油/弹/钢/铝） |
| `ownShips` | 自带这件装备的舰船 |
| `dock` | 特别船坞：`[{name: 项目名, text: 原文}]` |
| `shop` | 战利品：`{tier, part?, conditional?, price, limit, kind, comment?}`，`kind` 取 `拥有` / `兑换` |
| `events` | 其他获取文案 |
| `note` | 备注 |
| `intro` | 简介 |

空字段省略。

## 2. 装备获取方式

| 数据 | 获取方式 |
| --- | --- |
| 编号、稀有度、类型、数值、`desc`、`desc2`、废弃资源 | 舰R百科 `模块:数据库/装备` |
| 开发时间、获得方式、其他获得方式、备注 | 舰R百科 `Category:装备` 各页的 `{{装备}}` 模板 |
| 自带舰船 | 舰R百科 `模块:数据库/舰娘` 的 `eq1`–`eq4`|
| 特别船坞 | 获得方式文案里的「由特别船坞的〈项目〉项目开发/获取/获得/完成」 |
| 战利品档位、价格、限购数、兑换评价 | NGA 帖《[挖掘机技术组]战利品商店装备兑换指南（2026.10 更新）》，tid 37619560 |
| 限拥有 / 限兑换 分类 | 舰R百科 `战利品与功勋/战利品商店装备分类` |

## 3. 抓取数据
需要将[战利品兑换指南](https://bbs.nga.cn/read.php?tid=37619560)另存为 html。
```bash
# 百科装备数据
python scripts/fetch_equip.py --out resources/equip.json --cache .tmp/equip_cache

# 战利品
python scripts/fetch_loot_guide.py --input .tmp/loot/thread.html --out .tmp/loot/guide.json

# 合并
python scripts/fetch_equip.py --out resources/equip.json --guide .tmp/loot/guide.json
```

 `--cache` 指定缓存目录（`equip.lua`、`ships.lua`、`pages.json`、`rights.json`、`shop_page.json`），`--refresh` 忽略缓存。

## 4. 许可

- **舰R百科**：知识共享署名-非商业性使用-相同方式共享（CC BY-NC-SA）。`equip.json` 属于其内容的衍生数据，转载或再分发时必须署名 <https://www.zjsnrwiki.com/wiki>、以相同方式共享、且不得用于商业用途。许可见 `meta.licenseNote`。
- **NGA 帖**：版权归作者。脚本在 `meta.sources[].edition` 标注帖子的版本。
- **游戏美术与名称**：版权归幻萌网络。项目与幻萌网络无从属或合作关系。

## 5. 校验

`npm run sync` 会检查装备 `index` 。
