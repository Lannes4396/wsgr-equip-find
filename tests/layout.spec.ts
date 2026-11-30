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
  const step = size + gap
  return [
    box(x, y, x + size, y + size, score),
    box(x + step, y, x + step + size, y + size, score),
    box(x, y + step, x + size, y + step + size, score),
    box(x + step, y + step, x + step + size, y + step + size, score),
  ]
}

const widths = (out: Box[]): number[] => out.filter((b) => b.cls !== 2).map((b) => b.x1 - b.x0)

describe('layoutBoxes 定船与拟合', () => {
  it('略有偏差的四个格子被拟合成等间距网格', () => {
    const cells = [
      cell(29, 31, 39, 0.88),
      cell(77, 29, 41, 0.91),
      cell(31, 77, 39, 0.85),
      cell(75, 75, 41, 0.93),
    ]
    const container = box(2, 2, 104, 104, 0.96, 2)

    const out = layoutBoxes([...cells, container])

    expect(out).toHaveLength(5)
    expect(out.slice(0, 4)).toEqual([
      box(10, 10, 50, 50, 1),
      box(56, 10, 96, 50, 1),
      box(10, 56, 50, 96, 1),
      box(56, 56, 96, 96, 1),
    ])
    expect(widths(out).every((w) => w === 40)).toBe(true)
    expect(out.map((b) => b.y1 - b.y0).slice(0, 4)).toEqual([40, 40, 40, 40])
    // 列中心 30 与 76 的差就是节距
    expect(out[1].x0 - out[0].x0).toBe(46)
    expect(out[2].y0 - out[0].y0).toBe(46)
    expect(out[4]).toEqual(box(10, 10, 96, 96, 1, 2))
  })

  it('一字船的四个格子按中心 x 从左到右排', () => {
    const cells = [box(102, 10, 142, 50), box(10, 10, 50, 50), box(148, 10, 188, 50), box(56, 10, 96, 50)]

    const out = layoutBoxes(cells)

    expect(out).toHaveLength(5)
    expect(out.slice(0, 4).map((b) => b.x0)).toEqual([10, 56, 102, 148])
    expect(out.slice(0, 4).map((b) => b.y0)).toEqual([10, 10, 10, 10])
    expect(out[4]).toEqual(box(10, 10, 188, 50, 1, 2))
  })

  it('缺一格时按网格补出 cls0 的框', () => {
    const cells = [cell(30, 30, 40, 0.9), cell(76, 30, 40, 0.7), cell(30, 76, 40, 0.8)]

    const out = layoutBoxes(cells)

    expect(out).toHaveLength(5)
    expect(out[3]).toEqual(box(56, 56, 96, 96, 1, 0))
    expect(out[4]).toEqual(box(10, 10, 96, 96, 1, 2))
  })
})

describe('layoutBoxes 排除离群', () => {
  it('尺寸离群的格子被丢弃，也不参与拟合', () => {
    const left = [
      cell(30, 30, 38),
      cell(76, 30, 42),
      cell(30, 76, 39),
      cell(76, 76, 41),
    ]
    const right = [cell(220, 30, 40), cell(266, 30, 41), cell(220, 76, 39), cell(270, 76, 90)]

    const out = layoutBoxes([...left, ...right])

    expect(out).toHaveLength(10)
    expect(widths(out).every((w) => w === 40)).toBe(true)
    // 第四格被删掉后由第三列的轴心外推，中心落在 266 而不是离群框的 270
    expect(out[8]).toEqual(box(246, 56, 286, 96, 1, 0))
    expect(out[9]).toEqual(box(200, 10, 286, 96, 1, 2))
  })

  it('尺寸离群的框在定船之前就被丢掉，不占格位也不带走整条船', () => {
    const cells = squareShip(10, 10)
    // 盖住右上格的大框分数更高；不先删，它会和四个格子并成一个簇，簇里五格凑不成船
    const oversized = box(40, 6, 240, 206, 0.99)

    const out = layoutBoxes([...cells, oversized])

    expect(out).toHaveLength(5)
    expect(widths(out)).toEqual([40, 40, 40, 40])
    expect(out.slice(0, 4).map((b) => b.y0)).toEqual([10, 10, 56, 56])
  })

  it('分数低于阈值的真实 cls1 修正后仍然保留并可见', () => {
    const cells = squareShip(10, 10)
    const empty = { ...cells[1], score: 0.3, cls: 1 }

    const out = layoutBoxes([cells[0], empty, cells[2], cells[3]])

    expect(out.filter((b) => b.cls !== 2)).toHaveLength(4)
    expect(out[1].cls).toBe(1)
    // 修正后的框由几何先验决定，没有检测分数，一律记 1，玩家页的置信度筛选不再藏它
    expect(out[1].score).toBe(1)
  })

  it('尺寸只差几个像素的正确格子照旧保留，只按网格统一成中位尺寸', () => {
    const cells = squareShip(10, 10)
    const container = box(2, 2, 104, 104, 0.96, 2)
    // 右上格宽了 12px：这是检测抖动，删掉就只能补一个 cls0 回来
    const empty = { ...cells[1], x1: cells[1].x1 + 12, cls: 1 }

    const out = layoutBoxes([cells[0], empty, cells[2], cells[3], container])

    expect(out.filter((b) => b.cls !== 2)).toHaveLength(4)
    expect(out[1]).toMatchObject({ cls: 1, score: 1 })
    expect(widths(out)).toEqual([40, 40, 40, 40])
  })

  it('船容器外扩 10% 之外的散格被丢弃', () => {
    const container = box(10, 10, 96, 96, 0.95, 2)
    const cells = squareShip(10, 10)
    const stray = box(110, 20, 150, 60)

    const out = layoutBoxes([...cells, container, stray])

    expect(out).toHaveLength(5)
    expect(out.some((b) => b.x0 >= 100)).toBe(false)
  })

  it('两排舰队各自拟合，船宽离群的那艘整艘丢弃', () => {
    const first = [...squareShip(10, 10), ...squareShip(200, 10, 40, 8)]
    // 第三艘每格 56 宽，整船 118 宽，远大于同队另两艘
    const wide = [
      box(400, 10, 456, 50),
      box(462, 10, 518, 50),
      box(400, 56, 456, 96),
      box(462, 56, 518, 96),
    ]
    const second = [...squareShip(10, 400, 30, 5), ...squareShip(250, 400, 30, 5)]

    const out = layoutBoxes([...first, ...wide, ...second])

    expect(out).toHaveLength(20)
    expect(out.some((b) => b.x0 >= 250)).toBe(true)
    expect(out.some((b) => b.x0 >= 400)).toBe(false)

    const top = out.filter((b) => b.cls !== 2 && b.y0 < 100)
    const bottom = out.filter((b) => b.cls !== 2 && b.y0 >= 400)
    expect(top).toHaveLength(8)
    expect(bottom).toHaveLength(8)
    expect(new Set(top.map((b) => b.x1 - b.x0))).toEqual(new Set([40]))
    expect(new Set(bottom.map((b) => b.x1 - b.x0))).toEqual(new Set([30]))
    expect(new Set(bottom.map((b) => b.y1 - b.y0))).toEqual(new Set([30]))
  })

  it('同一排只差零点几像素的船不算离群', () => {
    const jitter = [0.5, 0.2, -0.1, 0.3, 0, -0.4]
    const input: Box[] = []
    for (let i = 0; i < 6; i += 1) {
      const x = i * 110
      const y = 100 + jitter[i]
      // 最后一艘的容器比同排窄 4px，宽度差在像素级抖动范围内
      const container = box(x - 4, y - 4, x + (i === 5 ? 86 : 90), y + 90, 0.96, 2)
      input.push(...squareShip(x, y), container)
    }

    const out = layoutBoxes(input)

    expect(out.filter((b) => b.cls === 2)).toHaveLength(6)
    expect(out.filter((b) => b.cls !== 2)).toHaveLength(24)
  })

  it('同排船宽差几个像素时整艘保留', () => {
    const input: Box[] = []
    // 四艘船同排，最后的容器比别的窄 8px：检测抖动，不该连船带格子一起丢掉
    for (let i = 0; i < 4; i += 1) {
      const x = i * 110
      input.push(...squareShip(x, 0), box(x - 4, -4, x + (i === 3 ? 82 : 90), 90, 0.96, 2))
    }

    const out = layoutBoxes(input)

    expect(out.filter((b) => b.cls === 2)).toHaveLength(4)
    expect(out.filter((b) => b.cls !== 2)).toHaveLength(16)
  })

  it('船间距离群时丢右侧那艘', () => {
    const ships = [
      ...squareShip(10, 10),
      ...squareShip(200, 10),
      ...squareShip(390, 10),
      ...squareShip(900, 10),
    ]

    const out = layoutBoxes(ships)

    expect(out).toHaveLength(15)
    expect(out.some((b) => b.x0 > 700)).toBe(false)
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
