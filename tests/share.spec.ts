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
  layout.columns.map((col) => col.map((item) => item.index))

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

  it('双列时序号不缺不重', () => {
    const layout = shareLayout(Array.from({ length: 24 }, (_, i) => row(i)))
    expect(flat(layout).flat().sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => i))
  })

  it('只有一艘船时不写节标题', () => {
    const layout = shareLayout(Array.from({ length: 6 }, (_, i) => row(i)))
    expect(layout.columns[0].some((item) => item.section)).toBe(false)
    expect(layout.height).toBe(6 * 30)
  })

  it('每换一艘船先写一行节标题', () => {
    const rows = [row(0, '舰船1'), row(1, '舰船1'), row(2, '舰船2'), row(3, '舰船2')]
    const layout = shareLayout(rows)
    const titles = layout.columns[0].filter((item) => item.section).map((item) => item.row.section)
    expect(titles).toEqual(['舰船1', '舰船2'])
    expect(layout.height).toBe(4 * 30 + 2 * 26)
  })

  it('第二列开头补写一次节标题', () => {
    const rows = Array.from({ length: 30 }, (_, i) => row(i, i < 15 ? '舰船1' : '舰船2'))
    const layout = shareLayout(rows)
    expect(layout.columns[1][0].section).toBe(true)
    expect(layout.columns[1][0].row.section).toBe('舰船2')
  })

  it('没给船内序号时按清单顺序编号', () => {
    const layout = shareLayout(Array.from({ length: 3 }, (_, i) => row(i)))
    expect(layout.columns[0].map((item) => item.n)).toEqual([1, 2, 3])
  })

  it('给了船内序号就照抄，同一张图里允许重复', () => {
    const rows = [row(0, '舰船1'), row(1, '舰船1'), row(2, '舰船2'), row(3, '舰船2')].map((r, i) => ({
      ...r,
      n: (i % 2) + 1,
    }))
    const layout = shareLayout(rows)
    expect(layout.columns[0].map((item) => item.n)).toEqual([1, 2, 1, 2])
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
