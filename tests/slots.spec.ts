import { describe, expect, it } from 'vitest'
import { pageSlots } from '../src/core/slots'
import type { Box, CellInfo, PageModel } from '../src/core/types'

function box(x: number, cls = 0): Box {
  return { x0: x, y0: 0, x1: x + 10, y1: 10, score: 0.9, cls }
}

const cell: CellInfo = { index: 3, name: '某装备', score: 0.8, margin: 0.2, cands: [] }

function page(over: Partial<PageModel> = {}): PageModel {
  return {
    id: 'p1',
    file: {} as File,
    width: 1000,
    height: 500,
    detect: [
      { id: 'd1', box: box(0) },
      { id: 'd2', box: box(20) },
    ],
    layout: null,
    edits: { removed: [], added: [], placed: {}, cells: {} },
    ...over,
  }
}

describe('pageSlots', () => {
  it('没有布局层时用检测层，顺序照检测输出', () => {
    expect(pageSlots(page()).map((s) => s.id)).toEqual(['d1', 'd2'])
  })

  it('有布局层时整份替换检测层', () => {
    const layout = [{ id: 'l0', box: box(40) }, { id: 'l1', box: box(60, 1) }]
    expect(pageSlots(page({ layout })).map((s) => s.id)).toEqual(['l0', 'l1'])
  })

  it('删掉的框不出现，工作集本身不动', () => {
    const p = page({ edits: { removed: ['d1'], added: [], placed: {}, cells: {} } })
    expect(pageSlots(p).map((s) => s.id)).toEqual(['d2'])
    expect(p.detect).toHaveLength(2)
  })

  it('自定义装备接在工作集后面', () => {
    const p = page({ edits: { removed: [], added: [{ id: 'u1', box: box(80) }], placed: {}, cells: {} } })
    expect(pageSlots(p).map((s) => s.id)).toEqual(['d1', 'd2', 'u1'])
  })

  it('自定义装备删掉之后 added 里也不再出现', () => {
    const p = page({ edits: { removed: ['u1'], added: [{ id: 'u1', box: box(80) }], placed: {}, cells: {} } })
    expect(pageSlots(p).map((s) => s.id)).toEqual(['d1', 'd2'])
  })

  it('挪过的位置覆盖原框，原框不变', () => {
    const p = page({ edits: { removed: [], added: [], placed: { d1: box(50) }, cells: {} } })
    expect(pageSlots(p)[0].box.x0).toBe(50)
    expect(p.detect[0].box.x0).toBe(0)
  })

  it('分类结果按框 id 挂上，没有结果的是 null', () => {
    const p = page({ edits: { removed: [], added: [], placed: {}, cells: { d2: cell } } })
    const slots = pageSlots(p)
    expect(slots[0].cell).toBeNull()
    expect(slots[1].cell).toBe(cell)
  })
})
