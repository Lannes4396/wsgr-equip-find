import { describe, expect, it } from 'vitest'
import { panelWidthFor, shareLayout, type ShareRow } from '../src/platform/share'

function row(index: number, section?: string): ShareRow {
  return {
    box: { x0: 0, y0: index * 40, x1: 60, y1: index * 40 + 30, score: 0.9, cls: 0 },
    name: `装备 ${index}`,
    section,
  }
}

const flat = (layout: ReturnType<typeof shareLayout>) =>
  layout.columns.map((col) => col.map((item) => (item.kind === 'section' ? item.text : item.index)))

describe('shareLayout', () => {
  it('条数少时单列', () => {
    const layout = shareLayout(Array.from({ length: 10 }, (_, i) => row(i)))
    expect(layout.cols).toBe(1)
    expect(layout.columns[0]).toHaveLength(10)
    expect(layout.height).toBe(10 * 30)
  })

  it('超过 22 条时双列且两列等分', () => {
    const layout = shareLayout(Array.from({ length: 30 }, (_, i) => row(i)))
    expect(layout.cols).toBe(2)
    expect(layout.columns[0]).toHaveLength(15)
    expect(layout.columns[1]).toHaveLength(15)
    expect(layout.height).toBe(15 * 30)
  })

  it('两块面板且条数少时单列，小节标题就地插入', () => {
    const rows = [row(0, '面板 1'), row(1, '面板 1'), row(2, '面板 1'), row(3, '面板 2'), row(4, '面板 2')]
    const layout = shareLayout(rows)
    expect(layout.cols).toBe(1)
    expect(flat(layout)).toEqual([['面板 1', 0, 1, 2, '面板 2', 3, 4]])
    expect(layout.height).toBe(5 * 30 + 2 * 26)
  })

  it('只有一个分节名时按普通列表处理', () => {
    const layout = shareLayout([row(0, '面板 1'), row(1, '面板 1')])
    expect(layout.cols).toBe(1)
    expect(layout.columns[0].every((item) => item.kind === 'row')).toBe(true)
  })

  it('条数多时双列序号不缺不重', () => {
    const layout = shareLayout(Array.from({ length: 24 }, (_, i) => row(i)))
    const indexes = layout.columns.flatMap((col) => col.map((item) => (item.kind === 'row' ? item.index : -1)))
    expect(indexes.sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => i))
  })

  it('两列各按整节分配，不把一节切开', () => {
    const rows = [
      ...Array.from({ length: 20 }, (_, i) => row(i, '面板 1')),
      ...Array.from({ length: 8 }, (_, i) => row(20 + i, '面板 2')),
    ]
    const layout = shareLayout(rows)
    expect(layout.cols).toBe(2)
    expect(flat(layout)).toEqual([
      ['面板 1', ...Array.from({ length: 20 }, (_, i) => i)],
      ['面板 2', ...Array.from({ length: 8 }, (_, i) => 20 + i)],
    ])
    expect(layout.height).toBe(26 + 20 * 30)
  })
})

describe('panelWidthFor', () => {
  const measure = (text: string) => text.length * 10

  it('短名字的单列清单用默认宽度', () => {
    expect(panelWidthFor(['装备 1', '装备 2'], 1, measure)).toBe(392)
  })

  it('两列时按最长名字撑开，保证每列放得下', () => {
    const width = panelWidthFor(['短', 'x'.repeat(21)], 2, measure)
    expect(width).toBe((21 * 10 + 26) * 2 + 26)
    expect((width - 26) / 2 - 26).toBeGreaterThanOrEqual(210)
  })

  it('超长名字也不会无限变宽', () => {
    expect(panelWidthFor(['y'.repeat(200)], 2, measure)).toBe(720)
  })

  it('空清单用默认宽度', () => {
    expect(panelWidthFor([], 1, measure)).toBe(392)
  })
})
