import { describe, expect, it } from 'vitest'
import { canvasBoxes, isVisible, visibleBoxes } from '@/core/visibility'
import type { Box, EditBox } from '@/core/types'

const box = (cls: number, score = 0.9): Box => ({ x0: 0, y0: 0, x1: 10, y1: 10, score, cls })

const item = (id: number, cls: number, score = 0.9, extra: Partial<EditBox> = {}): EditBox => ({
  id,
  box: box(cls, score),
  cell: null,
  ...extra,
})

describe('isVisible', () => {
  it('默认阈值下高于阈值的装备格可见', () => {
    expect(isVisible(item(1, 0, 0.8), 0.8)).toBe(true)
    expect(isVisible(item(1, 0, 0.79), 0.8)).toBe(false)
  })

  it('pinned 的低分框可见', () => {
    expect(isVisible(item(1, 0, 0.2, { pinned: true }), 0.8)).toBe(true)
  })

  it('hidden 优先于 pinned', () => {
    expect(isVisible(item(1, 0, 0.99, { hidden: true }), 0.8)).toBe(false)
  })

  it('非装备格必须 pinned 才可见', () => {
    expect(isVisible(item(1, 1, 0.99), 0.8)).toBe(false)
    expect(isVisible(item(1, 1, 0.99, { pinned: true }), 0.8)).toBe(true)
    expect(isVisible(item(1, 1, 0.99, { pinned: true, hidden: true }), 0.8)).toBe(false)
  })

  it('容器永远不可见', () => {
    expect(isVisible(item(1, 2, 0.99, { pinned: true }), 0.05)).toBe(false)
  })

  it('分类判成空格或非装备的格不列，除非 pinned', () => {
    const cell = { index: -1, name: '空', score: 0.9, margin: 0.2, top5: [] }
    expect(isVisible(item(1, 0, 0.99, { cell }), 0.8)).toBe(false)
    expect(isVisible(item(1, 0, 0.99, { cell, pinned: true }), 0.8)).toBe(true)
  })
})

describe('canvasBoxes', () => {
  it('不看显示阈值，低分装备格也画', () => {
    const boxes = [item(1, 0, 0.9), item(2, 0, 0.2), item(3, 0, 0.05)]
    expect(canvasBoxes(boxes).map((b) => b.id)).toEqual([1, 2, 3])
  })

  it('被隐藏的不画，非装备格要 pinned，容器永不画', () => {
    const boxes = [
      item(1, 0, 0.2),
      item(2, 0, 0.2, { hidden: true }),
      item(3, 1, 0.2),
      item(4, 1, 0.2, { pinned: true }),
      item(5, 2, 0.9),
    ]
    expect(canvasBoxes(boxes).map((b) => b.id)).toEqual([1, 4])
  })

  it('判成空格的格不画，pinned 的仍画', () => {
    const cell = { index: -2, name: '不是装备', score: 0.9, margin: 0.1, top5: [] }
    const boxes = [item(1, 0, 0.9, { cell }), item(2, 0, 0.9, { cell, pinned: true })]
    expect(canvasBoxes(boxes).map((b) => b.id)).toEqual([2])
  })
})

describe('visibleBoxes', () => {
  it('按阈值过滤并保留顺序', () => {
    const boxes = [item(1, 0, 0.9), item(2, 0, 0.3, { pinned: true }), item(3, 0, 0.5), item(4, 1, 0.9)]
    expect(visibleBoxes(boxes, 0.8).map((b) => b.id)).toEqual([1, 2])
  })

  it('阈值变化不改变底层框', () => {
    const boxes = [item(1, 0, 0.4), item(2, 0, 0.9)]
    expect(visibleBoxes(boxes, 0.05).length).toBe(2)
    expect(visibleBoxes(boxes, 0.95).length).toBe(0)
    expect(boxes.length).toBe(2)
  })
})
