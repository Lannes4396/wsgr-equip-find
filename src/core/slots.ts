import type { PageModel, Slot } from './types'

/**
 * 工作集 = `layout ?? detect`；显示 = 工作集 − `edits.removed` + `edits.added`，
 * 再按 `edits.placed` 覆盖位置与尺寸，按框 id 挂上分类结果缓存。
 * 导出、清单图与界面都走这一处，免得三份实现各算各的。
 */
export function pageSlots(page: PageModel): Slot[] {
  const removed = new Set(page.edits.removed)
  const { placed, cells } = page.edits
  const out: Slot[] = []
  for (const frame of page.layout ?? page.detect) {
    if (removed.has(frame.id)) continue
    out.push({ id: frame.id, box: placed[frame.id] ?? frame.box, cell: cells[frame.id] ?? null })
  }
  for (const frame of page.edits.added) {
    if (removed.has(frame.id)) continue
    out.push({ id: frame.id, box: placed[frame.id] ?? frame.box, cell: cells[frame.id] ?? null })
  }
  return out
}
