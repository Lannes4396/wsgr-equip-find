import { describe, expect, it } from 'vitest'
import { hintSummary, priorHints } from '@/core/prior'
import type { Box } from '@/core/types'

function box(x0: number, y0: number, x1: number, y1: number, cls = 0): Box {
  return { x0, y0, x1, y1, cls, score: 0.9 }
}

/** 一艘田字船：容器外框加四格。 */
function ship(x: number, y: number, size = 200, holes: number[] = []): Box[] {
  const half = size / 2
  const cells = [
    [0, 0],
    [half, 0],
    [0, half],
    [half, half],
  ]
  const quad = cells
    .filter((_, i) => !holes.includes(i))
    .map(([dx, dy]) => box(x + dx, y + dy, x + dx + half, y + dy + half))
  return [box(x, y, x + size, y + size, 2), ...quad]
}

describe('priorHints', () => {
  it('四格齐全时没有提示', () => {
    expect(priorHints(ship(0, 0))).toEqual([])
  })

  it('缺一格时指出缺在哪', () => {
    const hints = priorHints(ship(0, 0, 200, [3]))
    expect(hints).toHaveLength(1)
    expect(hints[0].kind).toBe('missing')
    expect(hints[0].rect?.x0).toBeCloseTo(100)
    expect(hints[0].rect?.y0).toBeCloseTo(100)
  })

  it('一字船是 1×4，缺的格子落在同一行', () => {
    const cont = box(0, 0, 400, 100, 2)
    const cells = [0, 1, 2].map((i) => box(i * 100, 0, (i + 1) * 100, 100))
    const hints = priorHints([cont, ...cells])
    expect(hints).toHaveLength(1)
    expect(hints[0].kind).toBe('missing')
    expect(hints[0].rect?.x0).toBeCloseTo(300)
    expect(hints[0].rect?.y0).toBeCloseTo(0)
  })

  it('容器里多于四格时算多余', () => {
    const extra = box(0, 0, 50, 50)
    const hints = priorHints([...ship(0, 0), extra])
    expect(hints.map((h) => h.kind)).toContain('extra')
  })

  it('落在容器外的格单独列出来', () => {
    const hints = priorHints([...ship(0, 0), box(600, 600, 700, 700)])
    expect(hints).toHaveLength(1)
    expect(hints[0].kind).toBe('stray')
    expect(hints[0].text).toBe('这个装备格不在任何船里')
  })

  it('一排超过 6 艘时算超编', () => {
    const boxes: Box[] = []
    for (let i = 0; i < 7; i += 1) boxes.push(...ship(i * 210, 0))
    const hints = priorHints(boxes)
    expect(hints.filter((h) => h.kind === 'crowd')).toHaveLength(1)
  })

  it('容器里的格点到 id 时带上框号', () => {
    const boxes = ship(0, 0)
    const hints = priorHints([...boxes, box(600, 600, 700, 700)], (b) => (b === boxes[0] ? 42 : 7))
    expect(hints[0].boxId).toBe(7)
  })
})

describe('hintSummary', () => {
  it('把提示合成一行', () => {
    const text = hintSummary([
      { kind: 'missing', text: '缺一格' },
      { kind: 'extra', text: '多一格' },
      { kind: 'stray', text: '不在船里' },
    ])
    expect(text).toBe('缺 1 格 · 1 个框格数不对 · 1 处不在船里')
  })

  it('没问题时是空串', () => {
    expect(hintSummary([])).toBe('')
  })
})

