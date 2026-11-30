/** 库里用 -1、-2 表示空槽与不是装备，界面上换成能读的两句话。 */
const SPECIAL: Record<number, string> = { [-1]: '没有装备', [-2]: '无法装备' }

export function slotLabel(index: number, name?: string): string {
  return SPECIAL[index] ?? (name || '没有匹配到装备')
}
