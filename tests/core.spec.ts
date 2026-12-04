import { describe, expect, it } from 'vitest'
import { decode, keepBySize, mergeSameCell, nms } from '../src/core/detect'
import { looksHeic } from '../src/core/image'
import { parseLibrary } from '../src/core/library'
import { CAND_MIN } from '../src/core/classify'
import { pickCandidates, similarSlots, topK } from '../src/core/match'
import { refOrder } from '../src/core/order'
import { PAD, padChw, tilesFor } from '../src/core/preprocess'
import { resizeRgbChw } from '../src/core/resize'
import type { Box } from '../src/core/types'

const box = (x0: number, y0: number, x1: number, y1: number, score = 0.9): Box => ({
  x0,
  y0,
  x1,
  y1,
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

  it('源缓冲比裁剪宽度宽时按 stride 取行，不斜切', () => {
    // 4×2 的源，每行 4 像素；只取左上 2×2
    const rgba = new Uint8ClampedArray(4 * 2 * 4)
    for (let i = 0; i < 4 * 2; i += 1) rgba[i * 4] = i < 4 ? 200 : 100
    const out = padChw(rgba, 2, 2, 4, PAD, 4)
    expect(out[0]).toBeCloseTo(200 / 255)
    expect(out[1]).toBeCloseTo(200 / 255)
    expect(out[4]).toBeCloseTo(100 / 255)
    expect(out[5]).toBeCloseTo(100 / 255)
    expect(out[2]).toBeCloseTo(PAD / 255)
  })
})

describe('decode', () => {
  it('前 4 通道是 cx,cy,w,h，第 5 通道是分数', () => {
    const anchors = 2
    const out = new Float32Array(5 * anchors)
    out.set([100, 500], 0)
    out.set([100, 500], anchors)
    out.set([40, 40], 2 * anchors)
    out.set([40, 40], 3 * anchors)
    out.set([0.9, 0.1], 4 * anchors)

    const boxes = decode(out, anchors, 1, 0.5)
    expect(boxes).toHaveLength(1)
    expect(boxes[0]).toMatchObject({ x0: 80, y0: 80, x1: 120, y1: 120 })
    expect(boxes[0].score).toBeCloseTo(0.9)
  })

  it('低于阈值不产出', () => {
    const out = new Float32Array([100, 100, 40, 40, 0.4])
    expect(decode(out, 1, 1, 0.5)).toHaveLength(0)
  })

  it('多类别的模型直接报错', () => {
    expect(() => decode(new Float32Array(6), 1, 2, 0.5)).toThrow('类别')
  })
})

describe('nms', () => {
  it('重叠只留分数高的', () => {
    const kept = nms([box(0, 0, 10, 10, 0.9), box(1, 1, 11, 11, 0.8)], 0.45)
    expect(kept).toHaveLength(1)
    expect(kept[0].score).toBeCloseTo(0.9)
  })

  it('同一格被检出两次时只留分数高的', () => {
    const kept = nms([box(0, 0, 76, 76, 0.6), box(0, 0, 76, 76, 0.3)], 0.2)
    expect(kept).toHaveLength(1)
    expect(kept[0].score).toBeCloseTo(0.6)
  })
})

describe('mergeSameCell', () => {
  it('半框与完整框合成一个：留完整几何，取较高分数', () => {
    const half = box(1212.7, 591.3, 1291.3, 639.7, 0.9629)
    const full = box(1213.2, 591.1, 1291.3, 668.9, 0.9609)
    const kept = mergeSameCell([half, full])
    expect(kept).toHaveLength(1)
    expect(kept[0].y1).toBeCloseTo(668.9)
    expect(kept[0].score).toBeCloseTo(0.9629)
  })

  it('四条边都对齐的重复框也合并，分数取高', () => {
    const kept = mergeSameCell([box(0, 0, 76, 76, 0.4), box(1, 1, 77, 77, 0.9)])
    expect(kept).toHaveLength(1)
    expect(kept[0].score).toBeCloseTo(0.9)
    expect(kept[0].x0).toBeCloseTo(0)
  })

  it('相邻两格只有两条边对齐，不合并', () => {
    const kept = mergeSameCell([box(0, 0, 76, 76), box(60, 0, 136, 76)])
    expect(kept).toHaveLength(2)
  })
})

describe('refOrder', () => {
  it('田字格按行再按列编号', () => {
    const boxes = [box(20, 20, 30, 30), box(20, 0, 30, 10), box(0, 20, 10, 30), box(0, 0, 10, 10)]
    expect(refOrder(boxes)).toEqual([3, 1, 2, 0])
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
  const meta = {
    sources: [{ name: '舰R百科', url: 'https://www.zjsnrwiki.com/', fields: '数值' }],
    licenseNote: 'CC BY-NC-SA',
    statOrder: ['火力', '命中'],
    types: { '1': '大型主炮' },
    devNote: '',
  }
  const equip = JSON.stringify({
    meta,
    items: [
      { index: 5, name: 'A', rarity: 1, type: 1 },
      { index: 9, name: 'B', rarity: 2, type: 2 },
    ],
  })

  /** 表头里 indices 把每行绑到图鉴 id 上；这里拼一份最小的 bin。 */
  function binFile(
    rows: number,
    dim: number,
    values?: number[],
    headerExtra: Record<string, unknown> = {},
    dtype: 'float32' | 'float16' = 'float32',
  ): ArrayBuffer {
    const indices = Array.from({ length: rows }, (_, i) => i + 1)
    const header = new TextEncoder().encode(
      JSON.stringify({ rows, dim, dtype, layout: 'row-major', byteorder: 'little', indices, ...headerExtra }),
    )
    const head = 8 + header.byteLength
    const numbers = values ?? new Array(rows * dim).fill(0)
    const data = dtype === 'float16' ? new Uint16Array(numbers.map(halfOf)) : new Float32Array(numbers)
    const buf = new ArrayBuffer(head + data.byteLength)
    const view = new DataView(buf)
    view.setUint32(0, 0x31425145, true)
    view.setUint32(4, header.byteLength, true)
    new Uint8Array(buf).set(header, 8)
    new Uint8Array(buf).set(new Uint8Array(data.buffer), head)
    return buf
  }

  const bin = binFile(2, 3, [1, 0, 0, 0, 1, 0], { indices: [5, 9] })

  it('按表头的 indices 把行对回图鉴', () => {
    const lib = parseLibrary(equip, bin)
    expect(lib.rows).toBe(2)
    expect(lib.dim).toBe(3)
    expect(lib.indices).toEqual([5, 9])
    expect(lib.bank[4]).toBe(1)
    expect(lib.records.map((r) => r.index)).toEqual([5, 9])
    expect(lib.records[1].name).toBe('B')
  })

  it('数据段尺寸与表头不符时拒绝', () => {
    const broken = binFile(2, 3, [1, 0, 0, 0, 1, 0], { indices: [5, 9] })
    const trimmed = broken.slice(0, broken.byteLength - 4)
    expect(() => parseLibrary(equip, trimmed)).toThrow(/不符/)
  })

  it('indices 个数与行数不符时拒绝', () => {
    expect(() => parseLibrary(equip, binFile(2, 3, undefined, { indices: [5] }))).toThrow(/indices 只有/)
  })

  it('表头没有 indices 时拒绝', () => {
    const raw = binFile(2, 3, undefined, { indices: undefined })
    expect(() => parseLibrary(equip, raw)).toThrow(/indices/)
  })

  it('indices 里的 id 不在图鉴里时拒绝', () => {
    expect(() => parseLibrary(equip, binFile(2, 3, undefined, { indices: [5, 7] }))).toThrow(/不在 equip.json/)
  })

  it('indices 重复时拒绝', () => {
    expect(() => parseLibrary(equip, binFile(2, 3, undefined, { indices: [5, 5] }))).toThrow(/重复/)
  })

  it('表头标识不对时拒绝', () => {
    const wrong = binFile(2, 3, undefined, { indices: [5, 9] })
    new DataView(wrong).setUint32(0, 0x31425146, true)
    expect(() => parseLibrary(equip, wrong)).toThrow(/标识/)
  })

  it('不认识的数值类型时拒绝', () => {
    const odd = binFile(2, 3, undefined, { indices: [5, 9], dtype: 'int8' }, 'float16')
    expect(() => parseLibrary(equip, odd)).toThrow(/只支持 float16/)
  })

  it('float16 载荷展开成 float32 后数值不变', () => {
    const half = binFile(2, 3, [1, 0.5, 0, 0, 1, 0], { indices: [5, 9] }, 'float16')
    const lib = parseLibrary(equip, half)
    expect(lib.bank).toBeInstanceOf(Float32Array)
    expect(lib.bank[0]).toBe(1)
    expect(lib.bank[1]).toBe(0.5)
    expect(lib.bank[4]).toBe(1)
  })

  it('indices 里的 -1 与 -2 认成空格与非装备格', () => {
    const lib = parseLibrary(equip, binFile(4, 3, undefined, { indices: [5, 9, -1, -2] }))
    expect(lib.records.map((r) => r.index)).toEqual([5, 9, -1, -2])
    expect(lib.records.map((r) => r.name)).toEqual(['A', 'B', '没有装备', '无法装备'])
  })

  it('indices 里出现别的负数时拒绝', () => {
    expect(() => parseLibrary(equip, binFile(2, 3, undefined, { indices: [5, -3] }))).toThrow(/未知的非装备类/)
  })

  it('meta 跟着图鉴一起读出来', () => {
    const lib = parseLibrary(equip, bin)
    expect(lib.meta.licenseNote).toBe('CC BY-NC-SA')
    expect(lib.meta.statOrder).toEqual(['火力', '命中'])
  })

  it('图鉴不是 { meta, items } 时拒绝', () => {
    expect(() => parseLibrary('[]', bin)).toThrow(/没有装备清单/)
  })

  it('清单为空时拒绝', () => {
    expect(() => parseLibrary(JSON.stringify({ meta, items: [] }), bin)).toThrow(/为空/)
  })

  it('缺 meta 时拒绝', () => {
    const items = [{ index: 5, name: 'A', rarity: 1, type: 1 }]
    expect(() => parseLibrary(JSON.stringify({ items }), binFile(1, 3, undefined, { indices: [5] }))).toThrow(/没有 meta/)
  })

  it('图鉴 id 重复时拒绝', () => {
    const items = [
      { index: 5, name: 'A', rarity: 1, type: 1 },
      { index: 5, name: 'B', rarity: 1, type: 1 },
    ]
    expect(() => parseLibrary(JSON.stringify({ meta, items }), binFile(1, 3, undefined, { indices: [5] }))).toThrow(/id 重复/)
  })
})

describe('topK', () => {
  it('点积最大的行排第一', () => {
    const bank = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])
    const hits = topK(new Float32Array([0.9, 0.1, 0]), bank, 3, 3, 2)
    expect(hits[0].slot).toBe(0)
    expect(hits[0].score).toBeCloseTo(0.9)
    expect(hits[1].slot).toBe(1)
  })

  it('查询维度不符时报错', () => {
    expect(() => topK(new Float32Array(2), new Float32Array(3), 1, 3, 1)).toThrow(/维度/)
  })
})

describe('similarSlots', () => {
  const bank = new Float32Array([1, 0, 0, 0.9, 0.44, 0, 0, 1, 0, 0, 0, 1])

  it('最相近的行排第一且不含自身', () => {
    const hits = similarSlots(bank, 4, 3, 0, 3)
    expect(hits[0].slot).toBe(1)
    expect(hits[0].score).toBeCloseTo(0.9)
    expect(hits.map((h) => h.slot)).not.toContain(0)
  })

  it('k 超过候选数时只返回其余行', () => {
    expect(similarSlots(bank, 4, 3, 2, 10)).toHaveLength(3)
  })

  it('位置越界报错', () => {
    expect(() => similarSlots(bank, 4, 3, 4, 2)).toThrow(/超出范围/)
  })
})

/** 测试里只用得到 0、0.5、1 这几个半精度值。 */
function halfOf(v: number): number {
  if (v === 0) return 0
  if (v === 1) return 0x3c00
  if (v === 0.5) return 0x3800
  throw new Error(`测试里没有 ${v} 的半精度写法`)
}

describe('pickCandidates', () => {
  const rec = (slot: number) => ({ index: slot + 1, name: `第 ${slot + 1} 件` })

  it('相似度到下限的候选都留下，顺序照相似度', () => {
    const hits = [
      { slot: 0, score: 0.9 },
      { slot: 1, score: 0.4 },
      { slot: 2, score: CAND_MIN },
    ]
    expect(pickCandidates(hits, rec).map((c) => c.score)).toEqual([0.9, 0.4, CAND_MIN])
  })

  it('低于下限的只留第一名，剩下的不往下拉里放', () => {
    const hits = [
      { slot: 3, score: 0.12 },
      { slot: 4, score: 0.1 },
    ]
    expect(pickCandidates(hits, rec)).toEqual([{ index: 4, score: 0.12, name: '第 4 件' }])
  })

  it('没有命中时返回空数组', () => {
    expect(pickCandidates([], rec)).toEqual([])
  })
})

describe('keepBySize', () => {
  it('丢掉偏离全图中位数的格子', () => {
    const boxes = [box(0, 0, 40, 40), box(60, 0, 100, 40), box(120, 0, 160, 40), box(0, 60, 40, 100), box(300, 300, 390, 390)]
    expect(keepBySize(boxes)).toHaveLength(4)
  })

  it('只有一个格子时不筛', () => {
    expect(keepBySize([box(0, 0, 200, 30)])).toHaveLength(1)
  })
})

describe('looksHeic', () => {
  it('扩展名和 MIME 都认，大小写无关', () => {
    expect(looksHeic({ name: 'IMG_0001.HEIC', type: '' })).toBe(true)
    expect(looksHeic({ name: 'a.heif', type: 'image/heif' })).toBe(true)
    expect(looksHeic({ name: 'a.heic', type: 'image/heic' })).toBe(true)
  })

  it('PNG 和 JPG 不算 HEIC', () => {
    expect(looksHeic({ name: 'shot.png', type: 'image/png' })).toBe(false)
    expect(looksHeic({ name: 'IMG_0001.jpg', type: 'image/jpeg' })).toBe(false)
    expect(looksHeic({ name: 'heic.png', type: 'image/png' })).toBe(false)
  })
})