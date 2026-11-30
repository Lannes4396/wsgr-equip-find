import { SPECIAL_SLOTS } from '@/core/library'

export function slotLabel(index: number, name?: string): string {
  return SPECIAL_SLOTS[index] ?? (name || '没有匹配到装备')
}
