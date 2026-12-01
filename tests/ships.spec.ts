import { describe, expect, it } from 'vitest'
import { orderBoxes } from '../src/core/order'
import { groupShips, shipClusters } from '../src/core/ships'
import type { Box, Slot } from '../src/core/types'

function grid(opts: { x: number; y: number; cols: number; rows: number; size?: number; gap?: number; cls?: number }): Box[] {
  const { x, y, cols, rows, size = 40, gap = 6, cls = 0 } = opts
  const out: Box[] = []
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x0 = x + c * (size + gap)
      const y0 = y + r * (size + gap)
      out.push({ x0, y0, x1: x0 + size, y1: y0 + size, score: 0.9, cls })
    }
  }
  return out
}

const labels = (boxes: Box[]): string[] =>
  shipClusters(boxes).map((c) => `${c.fleet + 1}-${c.ship + 1}:${c.boxes.length}`)

describe('shipClusters', () => {
  it('挨在一起的格子是同一艘船', () => {
    const boxes = grid({ x: 10, y: 10, cols: 4, rows: 3 })
    expect(labels(boxes)).toEqual(['1-1:12'])
  })

  it('同一行隔开的两艘船属于同一个舰队，从左边数起', () => {
    const left = grid({ x: 10, y: 10, cols: 3, rows: 3 })
    const right = grid({ x: 400, y: 10, cols: 3, rows: 3 })
    const boxes = [...right, ...left]
    expect(labels(boxes)).toEqual(['1-1:9', '1-2:9'])
    expect(shipClusters(boxes)[0].boxes.every((i) => boxes[i].x0 < 400)).toBe(true)
  })

  it('换行即新舰队', () => {
    const first = [grid({ x: 10, y: 10, cols: 2, rows: 2 }), grid({ x: 300, y: 10, cols: 2, rows: 2 })]
    const second = [grid({ x: 10, y: 400, cols: 2, rows: 2 }), grid({ x: 300, y: 400, cols: 2, rows: 2 })]
    const boxes = [...second[1], ...first[1], ...second[0], ...first[0]]
    expect(labels(boxes)).toEqual(['1-1:4', '1-2:4', '2-1:4', '2-2:4'])
  })

  it('单独一行的船自己就是舰队', () => {
    const top = grid({ x: 10, y: 10, cols: 3, rows: 2 })
    const bottom = grid({ x: 10, y: 300, cols: 3, rows: 2 })
    expect(labels([...bottom, ...top])).toEqual(['1-1:6', '2-1:6'])
  })

  it('容器不参与合并，也不并进任何船', () => {
    const left = grid({ x: 10, y: 10, cols: 2, rows: 3 })
    const right = grid({ x: 400, y: 10, cols: 2, rows: 3 })
    const cont: Box = { x0: 400, y0: 10, x1: 486, y1: 150, score: 0.97, cls: 2 }
    const boxes = [...left, ...right, cont]
    const clusters = shipClusters(boxes)
    expect(clusters).toHaveLength(2)
    expect(clusters.every((c) => c.boxes.length === 6)).toBe(true)
    expect(clusters.every((c) => !c.boxes.includes(boxes.length - 1))).toBe(true)
  })

  it('空输入返回空', () => {
    expect(shipClusters([])).toEqual([])
  })
})

describe('orderBoxes 按舰队与舰船排', () => {
  it('左边船的全部条目排在右边船之前', () => {
    const left = grid({ x: 10, y: 10, cols: 3, rows: 2 })
    const right = grid({ x: 400, y: 10, cols: 3, rows: 2 })
    const mixed: Box[] = []
    for (let i = 0; i < left.length; i += 1) mixed.push(right[i], left[i])

    const order = orderBoxes(mixed)
    expect(order).toHaveLength(mixed.length)
    const xs = order.map((i) => mixed[i].x0)
    expect(xs.slice(0, 6).every((x) => x < 400)).toBe(true)
    expect(xs.slice(6).every((x) => x >= 400)).toBe(true)
    expect(new Set(order).size).toBe(mixed.length)
  })

  it('单艘船按几何顺序逐行编号', () => {
    const boxes = grid({ x: 0, y: 0, cols: 3, rows: 2 })
    const shuffled = [boxes[5], boxes[0], boxes[3], boxes[1], boxes[4], boxes[2]]
    const order = orderBoxes(shuffled)
    expect(order.map((i) => shuffled[i])).toEqual([boxes[0], boxes[1], boxes[2], boxes[3], boxes[4], boxes[5]])
  })
})

const slotsOf = (boxes: Box[]): Slot[] => boxes.map((box, i) => ({ id: `s${i}`, box, cell: null }))

describe('groupShips 分船与编号', () => {
  it('容器框不参与分船，船由格子并簇得到', () => {
    const first = grid({ x: 0, y: 0, cols: 2, rows: 2 })
    const second = grid({ x: 200, y: 0, cols: 2, rows: 2 })
    const conts: Box[] = [
      { x0: 0, y0: 0, x1: 86, y1: 86, score: 0.9, cls: 2 },
      { x0: 200, y0: 0, x1: 286, y1: 86, score: 0.9, cls: 2 },
    ]
    const grouped = groupShips(slotsOf([...second, ...first, ...conts]), new Set())

    expect(grouped.fleets).toHaveLength(1)
    expect(grouped.fleets[0].ships.map((s) => s.cells.length)).toEqual([4, 4])
    const numbers = grouped.fleets[0].ships[0].cells.map((c) => grouped.numbers.get(c.id)?.index)
    expect(numbers).toEqual([1, 2, 3, 4])
  })

  it('容器误检不会把一艘船劈成两艘', () => {
    const cells = grid({ x: 0, y: 0, cols: 2, rows: 2 })
    const conts: Box[] = [
      { x0: 0, y0: 0, x1: 44, y1: 86, score: 0.9, cls: 2 },
      { x0: 42, y0: 0, x1: 86, y1: 86, score: 0.9, cls: 2 },
    ]
    const grouped = groupShips(slotsOf([...cells, ...conts]), new Set())

    expect(grouped.fleets).toHaveLength(1)
    expect(grouped.fleets[0].ships).toHaveLength(1)
    expect(grouped.fleets[0].ships[0].cells).toHaveLength(4)
  })

  it('容器框不进任何一组，同排三船算一个舰队', () => {
    const cells = [0, 1, 2].flatMap((i) => grid({ x: i * 200, y: 0, cols: 2, rows: 2 }))
    const conts: Box[] = [0, 1, 2].map((i) => ({ x0: i * 200, y0: 0, x1: i * 200 + 86, y1: 86, score: 0.9, cls: 2 }))
    const grouped = groupShips(slotsOf([...cells, ...conts]), new Set())

    expect(grouped.fleets).toHaveLength(1)
    expect(grouped.fleets[0].ships).toHaveLength(3)
    expect(grouped.fleets[0].ships.every((s) => s.cells.length === 4)).toBe(true)
    expect(grouped.fleets.flatMap((f) => f.ships.flatMap((s) => s.cells))).toHaveLength(12)
  })
  it('自定义装备不进任何船，也不编号', () => {
    const cells = grid({ x: 0, y: 0, cols: 2, rows: 2 })
    const drawn: Box = { x0: 400, y0: 300, x1: 460, y1: 360, score: 1, cls: 0 }
    const slots: Slot[] = [...slotsOf(cells), { id: 'u1', box: drawn, cell: null }]
    const grouped = groupShips(slots, new Set(['u1']))

    expect(grouped.loose.map((s) => s.id)).toEqual(['u1'])
    expect(grouped.numbers.has('u1')).toBe(false)
    expect(grouped.fleets[0].ships[0].cells).toHaveLength(4)
  })
})
