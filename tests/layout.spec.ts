import { describe, expect, it } from 'vitest'
import { layoutBoxes } from '../src/core/layout'
import type { Box } from '../src/core/types'

function box(x0: number, y0: number, x1: number, y1: number, score = 0.9, cls = 0): Box {
  return { x0, y0, x1, y1, score, cls }
}

/** 以中心点与边长造一个格子，方便按网格排布。 */
function cell(cx: number, cy: number, size: number, score = 0.9, cls = 0): Box {
  return box(cx - size / 2, cy - size / 2, cx + size / 2, cy + size / 2, score, cls)
}

/** 田字船：左上角 (x, y)，格边长 size，格间距 gap。 */
function squareShip(x: number, y: number, size = 40, gap = 6, score = 0.9): Box[] {
  return [
    box(x, y, x + size, y + size, score),
    box(x + size + gap, y, x + 2 * size + gap, y + size, score),
    box(x, y + size + gap, x + size, y + 2 * size + gap, score),
    box(x + size + gap, y + size + gap, x + 2 * size + gap, y + 2 * size + gap, score),
  ]
}

/** 一字船：左上角 (x, y)，四格横排。 */
function lineShip(x: number, y: number, size = 40, gap = 6): Box[] {
  return Array.from({ length: 4 }, (_, i) =>
    box(x + i * (size + gap), y, x + i * (size + gap) + size, y + size),
  )
}

const cellsOf = (out: Box[]): Box[] => out.filter((b) => b.cls !== 2)
const containersOf = (out: Box[]): Box[] => out.filter((b) => b.cls === 2)
const centerXs = (list: Box[]): number[] => list.map((b) => (b.x0 + b.x1) / 2)
const widths = (list: Box[]): number[] => list.map((b) => b.x1 - b.x0)

/** 拟合结果是解方程解出来的，比较时留浮点余量。 */
function expectBox(actual: Box, expected: [number, number, number, number], cls = 0): void {
  expect(actual.x0).toBeCloseTo(expected[0], 6)
  expect(actual.y0).toBeCloseTo(expected[1], 6)
  expect(actual.x1).toBeCloseTo(expected[2], 6)
  expect(actual.y1).toBeCloseTo(expected[3], 6)
  expect(actual.cls).toBe(cls)
}

describe('layoutBoxes 拟合', () => {
  it('略有偏差的四个格子被拟合成等间距网格', () => {
    const cells = [cell(29, 31, 39), cell(77, 29, 41), cell(31, 77, 39), cell(75, 75, 41)]
    const container = box(2, 2, 104, 104, 0.96, 2)

    const out = layoutBoxes([...cells, container])

    expect(out).toHaveLength(5)
    expectBox(out[0], [10, 10, 50, 50])
    expectBox(out[1], [56, 10, 96, 50])
    expectBox(out[2], [10, 56, 50, 96])
    expectBox(out[3], [56, 56, 96, 96])
    expectBox(out[4], [10, 10, 96, 96], 2)
    expect(out[1].x0 - out[0].x0).toBeCloseTo(46, 6)
    expect(out[2].y0 - out[0].y0).toBeCloseTo(46, 6)
  })

  it('一字船的四个格子按中心 x 从左到右排', () => {
    const cells = [box(102, 10, 142, 50), box(10, 10, 50, 50), box(148, 10, 188, 50), box(56, 10, 96, 50)]

    const out = layoutBoxes(cells)

    expect(out).toHaveLength(5)
    expect(out.slice(0, 4).map((b) => b.x0)).toEqual([10, 56, 102, 148].map((v) => expect.closeTo(v, 6)))
    expect(out.slice(0, 4).map((b) => b.y0)).toEqual([10, 10, 10, 10].map((v) => expect.closeTo(v, 6)))
    expectBox(out[4], [10, 10, 188, 50], 2)
  })

  it('缺一格时按栅格补出 cls0 的框', () => {
    const cells = [cell(30, 30, 40), cell(76, 30, 40), cell(30, 76, 40)]

    const out = layoutBoxes(cells)

    expect(out).toHaveLength(5)
    expectBox(out[3], [56, 56, 96, 96], 0)
    expectBox(out[4], [10, 10, 96, 96], 2)
  })

  it('一条边偏了 12px 的格子留在原位，只被拉回栅格', () => {
    const cells = squareShip(10, 10)
    const empty = { ...cells[1], x1: cells[1].x1 + 12, cls: 1 }

    const out = layoutBoxes([cells[0], empty, cells[2], cells[3]])

    expect(cellsOf(out)).toHaveLength(4)
    expect(out[1].cls).toBe(1)
    expect(out[1].score).toBe(1)
    expect(widths(cellsOf(out))).toEqual([40, 40, 40, 40].map((v) => expect.closeTo(v, 6)))
  })
})

describe('layoutBoxes 闭合', () => {
  it('一船的一条边偏 10px 时误差摊回全队，总位移为零', () => {
    const input = [
      ...lineShip(0, 10),
      ...lineShip(200, 10),
      ...lineShip(400, 10),
      ...lineShip(600, 10),
    ]
    const last = input[input.length - 1]
    input[input.length - 1] = { ...last, x1: last.x1 + 10 }

    const out = layoutBoxes(input)
    const placed = cellsOf(out)

    expect(placed).toHaveLength(16)
    // 全队共用一个节距：一条坏边漏进参数的部分不到半像素，不会随船序累积
    const pitch = placed[1].x0 - placed[0].x0
    expect(Math.abs(pitch - 46)).toBeLessThan(0.5)
    // 每个输入框中心的位移总和为零：闭合差按距离分摊，而不是整体平移
    const shift = placed.reduce(
      (sum, b, i) => sum + (b.x0 + b.x1) / 2 - (input[i].x0 + input[i].x1) / 2,
      0,
    )
    expect(shift).toBeCloseTo(0, 6)
  })

  it('四艘一字船按同一节距摆放，首尾都贴着各自的检测位置', () => {
    const input = [...lineShip(0, 10), ...lineShip(200, 10), ...lineShip(400, 10), ...lineShip(600, 10)]

    const out = layoutBoxes(input)
    const placed = cellsOf(out)
    const starts = placed.map((b) => b.x0).filter((_, i) => i % 4 === 0)

    expect(starts).toEqual([0, 200, 400, 600].map((v) => expect.closeTo(v, 6)))
  })
})

describe('layoutBoxes 归属', () => {
  it('同船并进 5 个框时只留外接矩形最小的 4 个', () => {
    const cells = [...squareShip(10, 10), cell(110, 30, 40)]
    const container = box(10, 10, 96, 96, 0.96, 2)

    const out = layoutBoxes([...cells, container])

    expect(cellsOf(out)).toHaveLength(4)
    expect(containersOf(out)).toHaveLength(1)
    expect(centerXs(cellsOf(out)).every((x) => x <= 96)).toBe(true)
  })

  it('容器尺寸不影响输出，格子与容器都按栅格重算', () => {
    const cells = squareShip(10, 10)
    // 容器的右边比格子窄 8px：容器的边不参与拟合
    const container = box(10, 10, 88, 96, 0.96, 2)

    const out = layoutBoxes([...cells, container])

    expect(out).toHaveLength(5)
    expectBox(out[4], [10, 10, 96, 96], 2)
    expect(widths(cellsOf(out)).every((w) => w === 40)).toBe(true)
  })

  it('误检的容器框不影响结果：容器只由栅格生成', () => {
    const cells = squareShip(10, 10)
    const real = box(10, 10, 96, 96, 0.96, 2)
    // 同一个位置上的第二个容器：按 cls2 定船时会各抢两格，得到两艘错船
    const phantom = box(18, 18, 104, 104, 0.61, 2)

    const out = layoutBoxes([...cells, real, phantom])

    expect(cellsOf(out)).toHaveLength(4)
    expect(containersOf(out)).toHaveLength(1)
    expectBox(out[4], [10, 10, 96, 96], 2)
  })

  it('没有容器时两艘相邻的船各成一艘', () => {
    const out = layoutBoxes([...squareShip(10, 10), ...squareShip(200, 10)])

    expect(cellsOf(out)).toHaveLength(8)
    expect(containersOf(out)).toHaveLength(2)
    expect(centerXs(containersOf(out))).toEqual([53, 243].map((v) => expect.closeTo(v, 6)))
  })

  it('离船较远的散格不成船，直接丢弃', () => {
    const container = box(10, 10, 96, 96, 0.95, 2)
    const stray = box(110, 20, 150, 60)

    const out = layoutBoxes([...squareShip(10, 10), container, stray])

    expect(cellsOf(out)).toHaveLength(4)
    expect(out.some((b) => b.x0 >= 100)).toBe(false)
  })

  it('两排舰队各自拟合，尺寸按各自的栅格统一', () => {
    const input = [
      ...squareShip(10, 10),
      ...squareShip(200, 10, 40, 8),
      ...squareShip(400, 10, 56, 6),
      ...squareShip(10, 400, 30, 5),
      ...squareShip(250, 400, 30, 5),
    ]

    const out = layoutBoxes(input)

    expect(containersOf(out)).toHaveLength(5)
    const top = cellsOf(out).filter((b) => (b.y0 + b.y1) / 2 < 200)
    const bottom = cellsOf(out).filter((b) => (b.y0 + b.y1) / 2 >= 200)
    expect(top).toHaveLength(12)
    expect(bottom).toHaveLength(8)
    // 上排三艘共用一套栅格：宽的那艘也被收到 40
    expect(new Set(widths(top).map((w) => Math.round(w)))).toEqual(new Set([40]))
    expect(new Set(widths(bottom).map((w) => Math.round(w)))).toEqual(new Set([30]))
  })
})

describe('layoutBoxes 边界与纯度', () => {
  it('空输入返回空', () => {
    expect(layoutBoxes([])).toEqual([])
  })

  it('只有容器时没有格子可拟合', () => {
    expect(layoutBoxes([box(10, 10, 96, 96, 0.9, 2)])).toEqual([])
  })

  it('落单的格子凑不成船', () => {
    expect(layoutBoxes([cell(30, 30, 40)])).toEqual([])
    expect(layoutBoxes([cell(30, 30, 40), cell(300, 300, 40)])).toEqual([])
  })

  it('不改传入的数组与对象', () => {
    const cells = [...squareShip(10, 10), cell(300, 20, 120)]
    const container = box(2, 2, 104, 104, 0.96, 2)
    const input = [...cells, container]
    const snapshot = JSON.stringify(input)

    const out = layoutBoxes(input)

    expect(JSON.stringify(input)).toBe(snapshot)
    expect(out.some((b) => input.includes(b))).toBe(false)
  })
})
