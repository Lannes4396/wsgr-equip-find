import { describe, expect, it } from 'vitest'
import { layoutBoxes } from '../src/core/layout'
import type { Box } from '../src/core/types'

function box(x0: number, y0: number, x1: number, y1: number, score = 0.9): Box {
  return { x0, y0, x1, y1, score }
}

/** 以中心点与边长造一个格子，方便按网格排布。 */
function cell(cx: number, cy: number, size: number, score = 0.9): Box {
  return box(cx - size / 2, cy - size / 2, cx + size / 2, cy + size / 2, score)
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

const centerXs = (list: Box[]): number[] => list.map((b) => (b.x0 + b.x1) / 2)
const widths = (list: Box[]): number[] => list.map((b) => b.x1 - b.x0)

/** 拟合结果是解方程解出来的，比较时留浮点余量。 */
function expectBox(actual: Box, expected: [number, number, number, number]): void {
  expect(actual.x0).toBeCloseTo(expected[0], 6)
  expect(actual.y0).toBeCloseTo(expected[1], 6)
  expect(actual.x1).toBeCloseTo(expected[2], 6)
  expect(actual.y1).toBeCloseTo(expected[3], 6)
}

describe('layoutBoxes 拟合', () => {
  it('略有偏差的四个格子被拟合成等间距网格', () => {
    const out = layoutBoxes([cell(29, 31, 39), cell(77, 29, 41), cell(31, 77, 39), cell(75, 75, 41)])

    expect(out).toHaveLength(4)
    expectBox(out[0], [10, 10, 50, 50])
    expectBox(out[1], [56, 10, 96, 50])
    expectBox(out[2], [10, 56, 50, 96])
    expectBox(out[3], [56, 56, 96, 96])
    expect(out[1].x0 - out[0].x0).toBeCloseTo(46, 6)
    expect(out[2].y0 - out[0].y0).toBeCloseTo(46, 6)
  })

  it('一字船的四个格子按中心 x 从左到右排', () => {
    const cells = [box(102, 10, 142, 50), box(10, 10, 50, 50), box(148, 10, 188, 50), box(56, 10, 96, 50)]

    const out = layoutBoxes(cells)

    expect(out).toHaveLength(4)
    expect(out.map((b) => b.x0)).toEqual([10, 56, 102, 148].map((v) => expect.closeTo(v, 6)))
    expect(out.map((b) => b.y0)).toEqual([10, 10, 10, 10].map((v) => expect.closeTo(v, 6)))
    expect(Math.max(...out.map((b) => b.x1))).toBeCloseTo(188, 6)
  })

  it('缺一格时按栅格补出第 4 格', () => {
    const out = layoutBoxes([cell(30, 30, 40), cell(76, 30, 40), cell(30, 76, 40)])

    expect(out).toHaveLength(4)
    expectBox(out[3], [56, 56, 96, 96])
    expect(out[3].score).toBe(1)
  })

  it('一条边偏了 12px 的格子留在原位，只被拉回栅格', () => {
    const cells = squareShip(10, 10)
    const bent = { ...cells[1], x1: cells[1].x1 + 12 }

    const out = layoutBoxes([cells[0], bent, cells[2], cells[3]])

    expect(out).toHaveLength(4)
    expect(out[1].score).toBe(1)
    expect(widths(out)).toEqual([40, 40, 40, 40].map((v) => expect.closeTo(v, 6)))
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

    expect(out).toHaveLength(16)
    // 全队共用一个节距：一条坏边漏进参数的部分不到半像素，不会随船序累积
    const pitch = out[1].x0 - out[0].x0
    expect(Math.abs(pitch - 46)).toBeLessThan(0.5)
    // 每个输入框中心的位移总和为零：闭合差按距离分摊，而不是整体平移
    const shift = out.reduce(
      (sum, b, i) => sum + (b.x0 + b.x1) / 2 - (input[i].x0 + input[i].x1) / 2,
      0,
    )
    expect(shift).toBeCloseTo(0, 6)
  })

  it('四艘一字船按同一节距摆放，首尾都贴着各自的检测位置', () => {
    const input = [...lineShip(0, 10), ...lineShip(200, 10), ...lineShip(400, 10), ...lineShip(600, 10)]

    const out = layoutBoxes(input)
    const starts = out.map((b) => b.x0).filter((_, i) => i % 4 === 0)

    expect(starts).toEqual([0, 200, 400, 600].map((v) => expect.closeTo(v, 6)))
  })
})

describe('layoutBoxes 归属', () => {
  it('同船并进 5 个框时只留外接矩形最小的 4 个', () => {
    const out = layoutBoxes([...squareShip(10, 10), cell(110, 30, 40)])

    expect(out).toHaveLength(4)
    expect(centerXs(out).every((x) => x <= 96)).toBe(true)
  })

  it('混进整艘船大小的框时只留格子', () => {
    const out = layoutBoxes([...squareShip(10, 10), box(10, 10, 88, 96, 0.96)])

    expect(out).toHaveLength(4)
    expect(widths(out).every((w) => w === 40)).toBe(true)
  })

  it('两艘相邻的船各成一艘', () => {
    const out = layoutBoxes([...squareShip(10, 10), ...squareShip(200, 10)])

    expect(out).toHaveLength(8)
    expect(out.slice(0, 4).map((b) => b.x0)).toEqual([10, 56, 10, 56].map((v) => expect.closeTo(v, 6)))
    expect(out.slice(4).map((b) => b.x0)).toEqual([200, 246, 200, 246].map((v) => expect.closeTo(v, 6)))
  })

  it('离船较远的散格不成船，直接丢弃', () => {
    const out = layoutBoxes([...squareShip(10, 10), cell(300, 300, 40)])

    expect(out).toHaveLength(4)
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

    expect(out).toHaveLength(20)
    const top = out.filter((b) => (b.y0 + b.y1) / 2 < 200)
    const bottom = out.filter((b) => (b.y0 + b.y1) / 2 >= 200)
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

  it('一个框凑不成船', () => {
    expect(layoutBoxes([box(10, 10, 96, 96)])).toEqual([])
  })

  it('落单的格子凑不成船', () => {
    expect(layoutBoxes([cell(30, 30, 40)])).toEqual([])
    expect(layoutBoxes([cell(30, 30, 40), cell(300, 300, 40)])).toEqual([])
  })

  it('不改传入的数组与对象', () => {
    const input = [...squareShip(10, 10), cell(300, 20, 120)]
    const snapshot = JSON.stringify(input)

    const out = layoutBoxes(input)

    expect(JSON.stringify(input)).toBe(snapshot)
    expect(out.some((b) => input.includes(b))).toBe(false)
  })
})
