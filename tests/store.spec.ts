import { describe, expect, it } from 'vitest'
import { isStoredPage } from '../src/platform/store'

function record(over: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    name: 'a.png',
    type: 'image/png',
    blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
    width: 965,
    height: 488,
    boxes: [
      {
        id: 1,
        box: { x0: 0, y0: 0, x1: 10, y1: 10, score: 0.5, cls: 0 },
        hidden: false,
        pinned: false,
      },
    ],
    batches: [],
    ...over,
  }
}

describe('isStoredPage', () => {
  it('接受完整记录', () => {
    expect(isStoredPage(record())).toBe(true)
  })

  it('框列表缺失时拒绝', () => {
    expect(isStoredPage(record({ boxes: null }))).toBe(false)
  })

  it('缺图片字节时拒绝', () => {
    expect(isStoredPage(record({ blob: undefined }))).toBe(false)
  })

  it('宽高不是正数时拒绝', () => {
    expect(isStoredPage(record({ width: 0 }))).toBe(false)
    expect(isStoredPage(record({ height: -1 }))).toBe(false)
  })

  it('框缺坐标时拒绝', () => {
    expect(isStoredPage(record({ boxes: [{ id: 1 }] }))).toBe(false)
  })

  it('不是对象时拒绝', () => {
    expect(isStoredPage(null)).toBe(false)
    expect(isStoredPage('p1')).toBe(false)
  })
})
