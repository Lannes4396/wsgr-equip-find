import type { EquipRecord } from './library'

/**
 * 片段语义，决定界面那一小块用什么底色与颜色：属性、特效、各种获取方式互不混淆。
 */
export type FactTone = 'stat' | 'effect' | 'own' | 'event' | 'task' | 'dock' | 'shop' | 'dev' | 'muted'

/** 行内一个片段；label 是字段名（属性用），tip 是被截断时看得见的完整内容。 */
export interface Fact {
  label?: string
  text: string
  tip?: string
  tone: FactTone
}

const EFFECT_SEP = '；'

/** 类型名优先取图鉴里的 typeName，缺了再查 meta.types。 */
export function typeName(record: EquipRecord | null, types: Record<string, string> = {}): string {
  if (!record) return ''
  return record.typeName || types[String(record.type)] || ''
}

function statEntries(record: EquipRecord, order: string[]): Array<[string, number | string]> {
  const stats = record.stats ?? {}
  const keys = order.length ? order : Object.keys(stats)
  const out: Array<[string, number | string]> = []
  for (const key of keys) {
    const value = stats[key]
    if (value === undefined || value === '') continue
    out.push([key, value])
  }
  /** statOrder 里没列到的键也要带上，免得新加的属性被默默丢掉。 */
  for (const [key, value] of Object.entries(stats)) {
    if (keys.includes(key) || value === '') continue
    out.push([key, value])
  }
  return out
}

/** 装备属性：射程这类文本值原样给出。 */
export function statFacts(record: EquipRecord | null, order: string[] = []): Fact[] {
  if (!record) return []
  return statEntries(record, order).map(([label, value]) => ({
    label,
    text: String(value),
    tone: 'stat' as const,
  }))
}

/** 特殊效果：wiki 里那条特效原文，以及从它拆出来的对空补正、对空倍率、铝耗。 */
export function effectFacts(record: EquipRecord | null): Fact[] {
  if (!record) return []
  const out: Fact[] = (record.effects ?? []).map((text) => ({ text, tone: 'effect' as const }))
  if (record.aac !== undefined) out.push({ text: `对空补正 ${record.aac}%`, tone: 'effect' })
  if (record.aaRate !== undefined) out.push({ text: `对空倍率 ${record.aaRate}`, tone: 'effect' })
  if (record.baux !== undefined) out.push({ text: `铝耗 ${record.baux}`, tone: 'effect' })
  return out
}

function shopTip(shop: NonNullable<EquipRecord['shop']>, tiers: Record<string, string>): string {
  const parts: string[] = []
  /** 「限拥有」算总数，「限兑换」只算兑换次数，两者不能都缩成 ×N。 */
  const cap = shop.limit ?? 1
  const kind = shop.kind === '拥有' ? '限拥有' : shop.kind === '兑换' ? '限兑换' : '限购'
  parts.push(`${kind} ${cap} 件`)
  if (shop.tier) {
    const label = `${shop.tier}${shop.part ? ` 第 ${shop.part} 部分` : ''}${shop.conditional ? '（有条件）' : ''}`
    const note = tiers[shop.conditional ? `${shop.tier} 有条件` : shop.tier] ?? ''
    parts.push(note ? `${label}：${note.replace(/。$/, '')}` : label)
  }
  if (shop.comment) parts.push(shop.comment)
  return parts.join(EFFECT_SEP)
}

/**
 * 获取方式：只给类别，细节进 tip。开发不管有没有配方都要占一格，「不可开发」本身是信息。
 */
export function obtainFacts(record: EquipRecord | null, tiers: Record<string, string> = {}): Fact[] {
  if (!record) return []
  const facts: Fact[] = []
  const ships = record.ownShips ?? []
  if (ships.length) {
    facts.push({ text: '舰船自带', tip: `共 ${ships.length} 艘：${ships.join('、')}`, tone: 'own' })
  }
  for (const entry of record.dock ?? []) {
    facts.push({ text: '特别船坞', tip: `${entry.name}：${entry.text}`, tone: 'dock' })
  }
  if (record.devTime) {
    const f = record.devFormula
    const tip = f?.length === 4 ? `开发阈值 油 ${f[0]} · 弹 ${f[1]} · 钢 ${f[2]} · 铝 ${f[3]}` : undefined
    facts.push({ text: `开发时长 ${record.devTime}`, tip, tone: 'dev' })
  } else {
    facts.push({ text: '不可开发', tone: 'dev' })
  }
  if (record.shop?.price) {
    facts.push({ text: `战利品 ${record.shop.price}`, tip: shopTip(record.shop, tiers), tone: 'shop' })
  }
  /** 活动与任务混在同一串文案里，按有没有「任务」二字分两块，免得把任务写成活动。 */
  const events = record.events ?? []
  const tasks = events.filter((text) => text.includes('任务'))
  const acts = events.filter((text) => !text.includes('任务'))
  if (acts.length) facts.push({ text: '活动奖励', tip: acts.join('\n'), tone: 'event' })
  if (tasks.length) facts.push({ text: '任务奖励', tip: tasks.join('\n'), tone: 'task' })
  return facts
}
/** 详情页的一段：触摸屏没有悬停，tip 里的东西必须摊开成正文。 */
export interface Section {
  title: string
  lines: string[]
}

/**
 * 移动端详情用的分段文本。与 obtainFacts 同源，保证行内 tooltip 里有的内容详情里都有；
 * 战利品那段直接复用 shopTip，避免两处各写一套「限拥有 / 限兑换」的措辞。
 */
export function detailSections(
  record: EquipRecord | null,
  tiers: Record<string, string> = {},
  order: string[] = [],
): Section[] {
  if (!record) return []
  const out: Section[] = []

  const stats = statEntries(record, order)
  if (stats.length) out.push({ title: '装备属性', lines: stats.map(([k, v]) => `${k} ${v}`) })

  const effects = effectFacts(record).map((f) => f.text)
  if (effects.length) out.push({ title: '特殊效果', lines: effects })

  const obtain: string[] = []
  const ships = record.ownShips ?? []
  if (ships.length) obtain.push(`舰船自带 · 共 ${ships.length} 艘：${ships.join('、')}`)
  for (const entry of record.dock ?? []) obtain.push(`特别船坞 · ${entry.name}：${entry.text}`)
  if (record.devTime) {
    obtain.push(`开发时长 ${record.devTime}`)
    const f = record.devFormula
    if (f?.length === 4) obtain.push(`开发阈值 油 ${f[0]} · 弹 ${f[1]} · 钢 ${f[2]} · 铝 ${f[3]}`)
  } else {
    obtain.push('不可开发')
  }
  if (record.shop?.price) obtain.push(`战利品 ${record.shop.price}；${shopTip(record.shop, tiers)}`)
  for (const text of record.events ?? []) {
    obtain.push(`${text.includes('任务') ? '任务奖励' : '活动奖励'}：${text}`)
  }
  if (obtain.length) out.push({ title: '获取方式', lines: obtain })

  return out
}
