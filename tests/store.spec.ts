import { describe, expect, it } from 'vitest'
import { isStoredPage } from '../src/platform/store'

const box = { x0: 0, y0: 0, x1: 10, y1: 10, score: 0.5, cls: 0 }

function record(over: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    name: 'a.png',
    type: 'image/png',
    blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
    width: 965,
    height: 488,
    detect: [{ id: 'd1', box }],
    layout: null,
    edits: {
      removed: [],
      added: [{ id: 'u1', box }],
      placed: { d1: box },
      cells: { d1: { index: 3, name: '某装备', score: 0.8, margin: 0.2, cands: [] } },
    },
    ...over,
  }
}

describe('isStoredPage', () => {
  it('接受完整记录', () => {
    expect(isStoredPage(record())).toBe(true)
  })

  it('接受带布局层的记录', () => {
    expect(isStoredPage(record({ layout: [{ id: 'l1', box }] }))).toBe(true)
  })

  it('检测层缺失或形状不对时拒绝', () => {
    expect(isStoredPage(record({ detect: null }))).toBe(false)
    expect(isStoredPage(record({ detect: [{ id: 1, box }] }))).toBe(false)
    expect(isStoredPage(record({ detect: [{ id: 'd1' }] }))).toBe(false)
  })

  it('布局层既不是 null 也不是框列表时拒绝', () => {
    expect(isStoredPage(record({ layout: undefined }))).toBe(false)
    expect(isStoredPage(record({ layout: [{ box }] }))).toBe(false)
  })

  it('编辑记录形状不对时拒绝', () => {
    expect(isStoredPage(record({ edits: undefined }))).toBe(false)
    expect(isStoredPage(record({ edits: { removed: [1], added: [], placed: {}, cells: {} } }))).toBe(false)
    expect(isStoredPage(record({ edits: { removed: [], added: [], placed: { d1: {} }, cells: {} } }))).toBe(false)
  })

  it('缺图片字节时拒绝', () => {
    expect(isStoredPage(record({ blob: undefined }))).toBe(false)
  })

  it('宽高不是正数时拒绝', () => {
    expect(isStoredPage(record({ width: 0 }))).toBe(false)
    expect(isStoredPage(record({ height: -1 }))).toBe(false)
  })

  it('不是对象时拒绝', () => {
    expect(isStoredPage(null)).toBe(false)
    expect(isStoredPage('p1')).toBe(false)
  })
})

describe('旧记录的候选字段', () => {
  it('top5 形状的候选照样能读出来', () => {
    const legacy = record({
      edits: {
        removed: [],
        added: [],
        placed: {},
        cells: { d1: { index: 3, name: '某装备', score: 0.8, margin: 0.2, top5: [] } },
      },
    })
    expect(isStoredPage(legacy)).toBe(true)
  })
})