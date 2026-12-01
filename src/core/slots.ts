import type { CellInfo, PageModel, Slot } from './types'

/**
 * 手动换成另一件装备：相似度取那一件的候选分数，没有对应候选就沿用原来的结果。
 * 用户在图鉴里翻出来的装备没有候选分数，这时沿用旧分数会显示成另一件装备的相似度，所以没有候选就不动它。
 */
export function pickCell(base: CellInfo | null, index: number, name: string): CellInfo {
  const picked = base?.cands.find((c) => c.index === index)
  return {
    index,
    name,
    score: picked?.score ?? base?.score ?? 0,
    margin: base?.margin ?? 0,
    cands: base?.cands ?? [],
    manual: true,
  }
}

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
