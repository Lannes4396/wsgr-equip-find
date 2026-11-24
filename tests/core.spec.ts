import { describe, expect, it } from 'vitest'
import { decode, nms } from '../src/core/detect'
import { parseLibrary, recordsByRow } from '../src/core/library'
import { topK } from '../src/core/match'
import { containerOrder, refOrder } from '../src/core/order'
import { PAD, padChw, tilesFor } from '../src/core/preprocess'
import { resizeRgbChw } from '../src/core/resize'
import type { Box } from '../src/core/types'

const box = (x0: number, y0: number, x1: number, y1: number, cls = 0, score = 0.9): Box => ({
  x0,
  y0,
  x1,
  y1,
  cls,
  score,
})

describe('tilesFor', () => {
  it('小于一块时原样返回', () => {
    expect(tilesFor(500, 400)).toEqual([{ x0: 0, y0: 0, x1: 500, y1: 400 }])
  })

  it('按 480 步长切，末列末行各补一块贴边', () => {
    expect(tilesFor(1000, 800).map((t) => [t.x0, t.y0])).toEqual([
      [0, 0],
      [360, 0],
      [0, 160],
      [360, 160],
    ])
  })

  it('长图每块都不超过 640', () => {
    for (const t of tilesFor(1351, 2601)) {
      expect(t.x1 - t.x0).toBeLessThanOrEqual(640)
      expect(t.y1 - t.y0).toBeLessThanOrEqual(640)
    }
  })
})

describe('padChw', () => {
  it('左上对齐，右下补 114 灰', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255])
    const out = padChw(rgba, 2, 2, 4)
    const plane = 16
    expect(out[0]).toBe(1)
    expect(out[1]).toBe(1)
    expect(out[2]).toBeCloseTo(PAD / 255)
    expect(out[3]).toBeCloseTo(PAD / 255)
    expect(out[4]).toBe(1)
    expect(out[12]).toBeCloseTo(PAD / 255)
    expect(out[plane + 0]).toBe(0)
    expect(out[2 * plane + 0]).toBe(0)
  })
})

describe('decode', () => {
  it('前 4 通道是 cx,cy,w,h，后 C 通道取最大类', () => {
    const anchors = 2
    const nc = 2
    const out = new Float32Array((4 + nc) * anchors)
    out.set([100, 500], 0)
    out.set([100, 500], anchors)
    out.set([40, 40], 2 * anchors)
    out.set([40, 40], 3 * anchors)
    out.set([0.9, 0.1], 4 * anchors)
    out.set([0.1, 0.8], 5 * anchors)

    const boxes = decode(out, anchors, nc, 0.5)
    expect(boxes).toHaveLength(2)
    expect(boxes[0]).toMatchObject({ x0: 80, y0: 80, x1: 120, y1: 120, cls: 0 })
    expect(boxes[0].score).toBeCloseTo(0.9)
    expect(boxes[1]).toMatchObject({ x0: 480, y0: 480, x1: 520, y1: 520, cls: 1 })
    expect(boxes[1].score).toBeCloseTo(0.8)
  })

  it('低于阈值不产出', () => {
    const out = new Float32Array([100, 100, 40, 40, 0.4, 0.3])
    expect(decode(out, 1, 2, 0.5)).toHaveLength(0)
  })
})

describe('nms', () => {
  it('同类重叠只留分数高的', () => {
    const kept = nms([box(0, 0, 10, 10, 0, 0.9), box(1, 1, 11, 11, 0, 0.8)], 0.45)
    expect(kept).toHaveLength(1)
    expect(kept[0].score).toBeCloseTo(0.9)
  })

  it('容器与格子重叠时都保留', () => {
    const kept = nms([box(0, 0, 100, 100, 2, 0.9), box(0, 0, 48, 48, 0, 0.8)], 0.45)
    expect(kept).toHaveLength(2)
  })
})

describe('refOrder', () => {
  it('田字格按行再按列编号', () => {
    const boxes = [box(20, 20, 30, 30), box(20, 0, 30, 10), box(0, 20, 10, 30), box(0, 0, 10, 10)]
    expect(refOrder(boxes)).toEqual([3, 1, 2, 0])
  })
})

describe('containerOrder', () => {
  it('一字形容器内按 x 排序', () => {
    const boxes = [
      box(80, 10, 90, 40),
      box(5, 10, 15, 40),
      box(0, 0, 100, 50, 2),
      box(55, 10, 65, 40),
      box(30, 10, 40, 40),
    ]
    expect(containerOrder(boxes)).toEqual([1, 4, 3, 0])
  })

  it('田字形容器内按行再按列排序', () => {
    const boxes = [
      box(25, 25, 45, 45),
      box(0, 0, 20, 20),
      box(0, 0, 50, 50, 2),
      box(25, 0, 45, 20),
      box(0, 25, 20, 45),
    ]
    expect(containerOrder(boxes)).toEqual([1, 3, 4, 0])
  })

  it('没有容器时退回几何排序', () => {
    const boxes = [box(20, 0, 30, 10), box(0, 0, 10, 10)]
    expect(containerOrder(boxes)).toEqual([1, 0])
  })
})

describe('resizeRgbChw', () => {
  it('常数图拉伸后仍是同一个常数', () => {
    const rgba = new Uint8ClampedArray(2 * 2 * 4)
    for (let i = 0; i < 4; i += 1) {
      rgba[i * 4] = 10
      rgba[i * 4 + 1] = 20
      rgba[i * 4 + 2] = 30
      rgba[i * 4 + 3] = 255
    }
    const out = resizeRgbChw(rgba, 2, 2, 4, 4)
    const plane = 16
    expect(out[0]).toBeCloseTo(10 / 255, 5)
    expect(out[plane]).toBeCloseTo(20 / 255, 5)
    expect(out[2 * plane]).toBeCloseTo(30 / 255, 5)
    expect(out[15]).toBeCloseTo(10 / 255, 5)
  })

  it('输出固定为 256×256', () => {
    const rgba = new Uint8ClampedArray(49 * 49 * 4).fill(128)
    const out = resizeRgbChw(rgba, 49, 49, 256, 256)
    expect(out).toHaveLength(3 * 256 * 256)
  })
})

describe('parseLibrary', () => {
  const equip = JSON.stringify([
    { index: 5, name: 'A', rarity: 1, type: 1, row: 0 },
    { index: 9, name: 'B', rarity: 2, type: 2, row: 1 },
  ])
  const bin = new ArrayBuffer(2 * 3 * 4)

  it('行数与 bin 尺寸自洽时通过', () => {
    const lib = parseLibrary(equip, bin)
    expect(lib.rows).toBe(2)
    expect(lib.dim).toBe(3)
    expect(lib.bank).toHaveLength(6)
  })

  it('bin 尺寸不符时拒绝', () => {
    expect(() => parseLibrary(equip, new ArrayBuffer(5 * 4))).toThrow(/整数倍/)
  })

  it('行号重复时拒绝', () => {
    const dup = JSON.stringify([
      { index: 5, name: 'A', rarity: 1, type: 1, row: 0 },
      { index: 9, name: 'B', rarity: 2, type: 2, row: 0 },
    ])
    expect(() => parseLibrary(dup, bin)).toThrow(/重复/)
  })

  it('recordsByRow 按行号取记录', () => {
    const lib = parseLibrary(equip, bin)
    expect(recordsByRow(lib)[1].index).toBe(9)
  })
})

describe('topK', () => {
  it('点积最大的行排第一', () => {
    const bank = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])
    const hits = topK(new Float32Array([0.9, 0.1, 0]), bank, 3, 3, 2)
    expect(hits[0].row).toBe(0)
    expect(hits[0].score).toBeCloseTo(0.9)
    expect(hits[1].row).toBe(1)
  })

  it('查询维度不符时报错', () => {
    expect(() => topK(new Float32Array(2), new Float32Array(3), 1, 3, 1)).toThrow(/维度/)
  })
})
