import { describe, expect, it } from 'vitest'
import { detailSections, effectFacts, obtainFacts, statFacts, typeName } from '../src/core/facts'
import type { EquipRecord } from '../src/core/library'

const ORDER = ['火力', '命中', '射程', '对空']

function record(patch: Partial<EquipRecord> = {}): EquipRecord {
  return { index: 1, name: '测试炮', rarity: 3, type: 15, ...patch }
}

describe('typeName', () => {
  it('先用图鉴里的 typeName，再退回 meta.types', () => {
    expect(typeName(record({ typeName: '大型主炮' }))).toBe('大型主炮')
    expect(typeName(record({ type: 16 }), { 16: '中型主炮（重）' })).toBe('中型主炮（重）')
    expect(typeName(null)).toBe('')
  })
})

describe('statFacts', () => {
  it('按 statOrder 排主属性，字段名与值分开', () => {
    const facts = statFacts(record({ stats: { 射程: '长', 火力: 20, 命中: 5 } }), ORDER)
    expect(facts).toEqual([
      { label: '火力', text: '20', tone: 'stat' },
      { label: '命中', text: '5', tone: 'stat' },
      { label: '射程', text: '长', tone: 'stat' },
    ])
  })

  it('statOrder 里没有的属性照样列出来', () => {
    expect(statFacts(record({ stats: { 火力: 20, 装甲: 3 } }), ['火力']).map((f) => f.label))
      .toEqual(['火力', '装甲'])
  })

  it('没有 statOrder 时按数据本身的顺序', () => {
    expect(statFacts(record({ stats: { 对空: 9, 火力: 1 } })).map((f) => f.label)).toEqual(['对空', '火力'])
  })

  it('空值不占位', () => {
    expect(statFacts(record())).toEqual([])
    expect(statFacts(null)).toEqual([])
    expect(statFacts(record({ stats: { 火力: '', 命中: 0 } }), ORDER)).toEqual([
      { label: '命中', text: '0', tone: 'stat' },
    ])
  })
})

describe('effectFacts', () => {
  it('特效原文在前，派生值在后', () => {
    const facts = effectFacts(record({ effects: ['增加15%护甲穿透', 'C国舰船装备时提高25%伤害'], aac: 60, aaRate: 1.2, baux: 2 }))
    expect(facts.map((f) => f.text)).toEqual([
      '增加15%护甲穿透',
      'C国舰船装备时提高25%伤害',
      '对空补正 60%',
      '对空倍率 1.2',
      '铝耗 2',
    ])
    expect(facts.every((f) => f.tone === 'effect')).toBe(true)
  })

  it('没有特效与派生值时返回空数组', () => {
    expect(effectFacts(record())).toEqual([])
    expect(effectFacts(null)).toEqual([])
  })
})

describe('obtainFacts', () => {
  it('自带只报类别，名单放进 tip', () => {
    const facts = obtainFacts(record({ ownShips: ['胡德', '俾斯麦·改'] }))
    expect(facts[0]).toEqual({ text: '舰船自带', tip: '共 2 艘：胡德、俾斯麦·改', tone: 'own' })
  })

  it('开发时长带阈值，不可开发也占一格', () => {
    expect(obtainFacts(record({ devTime: '0:40:50', devFormula: [10, 130, 210, 10] }))).toEqual([
      { text: '开发时长 0:40:50', tip: '开发阈值 油 10 · 弹 130 · 钢 210 · 铝 10', tone: 'dev' },
    ])
    expect(obtainFacts(record())).toEqual([{ text: '不可开发', tone: 'dev' }])
  })

  it('没有阈值时 tip 为空', () => {
    expect(obtainFacts(record({ devTime: '0:05:00' }))[0].tip).toBeUndefined()
  })

  it('战利品只给价格，限购与档位说明进 tip', () => {
    const facts = obtainFacts(
      record({ shop: { tier: 'T2', part: 1, price: 90, limit: 4, kind: '兑换', comment: '性价比高' } }),
      { T2: '大概符合以下条件中至少一个：有战术价值。' },
    )
    expect(facts.map((f) => f.text)).toEqual(['不可开发', '战利品 90'])
    expect(facts.find((f) => f.tone === 'shop')).toEqual({
      text: '战利品 90',
      tip: '限兑换 4 件；T2 第 1 部分：大概符合以下条件中至少一个：有战术价值；性价比高',
      tone: 'shop',
    })
  })

  it('限拥有与限兑换分开写', () => {
    expect(obtainFacts(record({ shop: { tier: 'T3', price: 85, limit: 1, kind: '拥有' } })).find((f) => f.tone === 'shop')?.tip)
      .toBe('限拥有 1 件；T3')
  })

  it('没有卡池分类时退回限购', () => {
    expect(obtainFacts(record({ shop: { tier: 'T1', price: 130 } })).find((f) => f.tone === 'shop')?.tip).toBe('限购 1 件；T1')
  })

  it('特别船坞单独算一种来源，tip 带项目名与原文', () => {
    const facts = obtainFacts(record({ dock: [{ name: '济南', text: '由特别船坞的济南项目开发' }] }))
    expect(facts[0]).toEqual({ text: '特别船坞', tip: '济南：由特别船坞的济南项目开发', tone: 'dock' })
  })

  it('活动与任务分两块，原文进 tip', () => {
    const facts = obtainFacts(
      record({ events: ['2014年10月23日登录奖励', '「乌兰○托附近水域(1-5)的恶魔」任务奖励'] }),
    )
    expect(facts.map((f) => f.text)).toEqual(['不可开发', '活动奖励', '任务奖励'])
    expect(facts[1].tip).toBe('2014年10月23日登录奖励')
    expect(facts[2].tip).toBe('「乌兰○托附近水域(1-5)的恶魔」任务奖励')
  })

  it('顺序是自带、船坞、开发、战利品、活动、任务', () => {
    const facts = obtainFacts(
      record({
        ownShips: ['胡德'],
        dock: [{ name: '济南', text: '由特别船坞的济南项目开发' }],
        devTime: '0:05:00',
        devFormula: [10, 10, 10, 10],
        shop: { tier: 'T1', price: 130, limit: 1, kind: '拥有' },
        events: ['2014年10月23日登录奖励', '某任务奖励'],
      }),
    )
    expect(facts.map((f) => f.text)).toEqual(['舰船自带', '特别船坞', '开发时长 0:05:00', '战利品 130', '活动奖励', '任务奖励'])
  })

  it('没有任何来源时也给出不可开发', () => {
    expect(obtainFacts(null)).toEqual([])
        expect(obtainFacts(record({ ownShips: [], dock: [], devTime: '' })).map((f) => f.text)).toEqual(['不可开发'])
  })
})
describe('detailSections', () => {
  const TIERS = { T1: '战术价值极高', T2: '有战术价值' }

  it('分段顺序是装备属性、特殊效果、获取方式', () => {
    const sections = detailSections(
      record({
        stats: { 火力: 20, 射程: '长' },
        effects: ['增加15%护甲穿透'],
        aac: 25,
        devTime: '0:05:00',
      }),
      TIERS,
      ORDER,
    )
    expect(sections.map((s) => s.title)).toEqual(['装备属性', '特殊效果', '获取方式'])
    expect(sections[0].lines).toEqual(['火力 20', '射程 长'])
    expect(sections[1].lines).toEqual(['增加15%护甲穿透', '对空补正 25%'])
  })

  it('战利品那段带限购方式与档位说明', () => {
    const obtain = detailSections(
      record({ shop: { tier: 'T1', price: 130, limit: 1, kind: '拥有', comment: '推荐。' } }),
      TIERS,
    ).find((s) => s.title === '获取方式')!
    expect(obtain.lines).toEqual(['不可开发', '战利品 130；限拥有 1 件；T1：战术价值极高；推荐。'])
  })

  it('开发配方摊成阈值，活动与任务分开写', () => {
    const obtain = detailSections(
      record({
        devTime: '0:40:50',
        devFormula: [10, 130, 210, 10],
        events: ['2014年10月23日登录奖励', '某任务奖励'],
      }),
    ).find((s) => s.title === '获取方式')!
    expect(obtain.lines).toEqual([
      '开发时长 0:40:50',
      '开发阈值 油 10 · 弹 130 · 钢 210 · 铝 10',
      '活动奖励：2014年10月23日登录奖励',
      '任务奖励：某任务奖励',
    ])
  })

  it('没有资料时不硬凑分段', () => {
    expect(detailSections(record())).toEqual([{ title: '获取方式', lines: ['不可开发'] }])
    expect(detailSections(null)).toEqual([])
  })

  it('行内 tooltip 里的每句都能在详情里找到', () => {
    const full = record({
      stats: { 火力: 24 },
      effects: ['增加15%护甲穿透'],
      aac: 25,
      aaRate: 1,
      baux: 8,
      ownShips: ['南达科他(BB-57)', '华盛顿（儿童节）'],
      dock: [{ name: '济南', text: '由特别船坞的济南项目开发' }],
      devTime: '0:40:50',
      devFormula: [10, 130, 210, 10],
      shop: { tier: 'T2', part: 1, price: 120, limit: 2, kind: '兑换', comment: '穿甲弹属性很好' },
      events: ['2014年10月23日登录奖励', '「乌兰○托附近水域(1-5)的恶魔」任务奖励'],
    })
    const text = detailSections(full, TIERS, ORDER)
      .flatMap((s) => s.lines)
      .join('\n')
    for (const fact of [...effectFacts(full), ...obtainFacts(full, TIERS)]) {
      for (const piece of (fact.tip ?? '').split(/[\n；]/).filter(Boolean)) {
        expect(text, `${fact.text} 的「${piece}」`).toContain(piece)
      }
    }
  })
})
