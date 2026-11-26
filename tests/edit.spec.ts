import { describe, expect, it } from 'vitest'
import { clampBox, hitTest, mergeBatch, moveBox, resizeBox, MIN_SIDE } from '../src/core/edit'
import type { Box, EditBox } from '../src/core/types'

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({
  x0,
  y0,
  x1,
  y1,
  score: 0.9,
  cls: 0,
})

const item = (id: number, b: Box): EditBox => ({ id, box: b, cell: null })

describe('moveBox', () => {
  it('保持宽高，只改位置', () => {
    expect(moveBox(box(10, 20, 110, 70), 5, -5, 500, 400)).toMatchObject({
      x0: 15,
      y0: 15,
      x1: 115,
      y1: 65,
    })
  })

  it('左上越界时贴边', () => {
    expect(moveBox(box(10, 20, 110, 70), -50, -50, 500, 400)).toMatchObject({ x0: 0, y0: 0, x1: 100, y1: 50 })
  })

  it('右下越界时贴边', () => {
    expect(moveBox(box(400, 350, 480, 390), 100, 100, 500, 400)).toMatchObject({ x0: 420, y0: 360, x1: 500, y1: 400 })
  })

  it('框比画布大时左上贴 0', () => {
    expect(moveBox(box(0, 0, 800, 600), 10, 10, 500, 400)).toMatchObject({ x0: 0, y0: 0, x1: 800, y1: 600 })
  })
})

describe('resizeBox', () => {
  it('拖右下角同时改宽高', () => {
    expect(resizeBox(box(10, 10, 110, 60), 'se', 20, 30, 500, 400)).toMatchObject({
      x0: 10,
      y0: 10,
      x1: 130,
      y1: 90,
    })
  })

  it('拖左上角固定右下角', () => {
    expect(resizeBox(box(50, 50, 150, 100), 'nw', -20, -10, 500, 400)).toMatchObject({
      x0: 30,
      y0: 40,
      x1: 150,
      y1: 100,
    })
  })

  it('宽高不小于最小边', () => {
    const r = resizeBox(box(100, 100, 200, 200), 'se', -500, -500, 500, 400)
    expect(r.x1 - r.x0).toBe(MIN_SIDE)
    expect(r.y1 - r.y0).toBe(MIN_SIDE)
  })

  it('不越出画布', () => {
    const r = resizeBox(box(400, 350, 480, 390), 'se', 500, 500, 500, 400)
    expect(r.x1).toBe(500)
    expect(r.y1).toBe(400)
  })

  it('左上不越出 0', () => {
    const r = resizeBox(box(10, 10, 100, 100), 'nw', -500, -500, 500, 400)
    expect(r.x0).toBe(0)
    expect(r.y0).toBe(0)
  })
})

describe('hitTest', () => {
  const boxes = [item(1, box(0, 0, 100, 100)), item(2, box(50, 50, 150, 150))]

  it('重叠处取最上层', () => {
    expect(hitTest(boxes, 60, 60, 0)?.id).toBe(2)
  })

  it('空白处返回 null', () => {
    expect(hitTest(boxes, 300, 300, 0)).toBeNull()
  })

  it('pad 扩张命中边缘外侧', () => {
    expect(hitTest(boxes, -3, 50, 4)?.id).toBe(1)
  })
})

describe('mergeBatch', () => {
  const old = [item(1, box(0, 0, 50, 50)), item(2, box(200, 200, 250, 250))]
  const incoming = [item(3, box(30, 30, 80, 80))]

  it('整页重检替换全部', () => {
    expect(mergeBatch(old, incoming, null).map((b) => b.id)).toEqual([3])
  })

  it('区域重检只删中心落在 rect 内的旧框', () => {
    const rect = box(0, 0, 100, 100)
    expect(mergeBatch(old, incoming, rect).map((b) => b.id)).toEqual([2, 3])
  })

  it('中心在 rect 外的大框保留', () => {
    const big = [item(4, box(90, 90, 300, 300))]
    const rect = box(0, 0, 150, 150)
    expect(mergeBatch(big, incoming, rect).map((b) => b.id)).toEqual([4, 3])
  })

  it('同位置的检出接手手动指定的装备', () => {
    const manual: EditBox = {
      ...item(1, box(0, 0, 50, 50)),
      cell: { index: 7, name: '某装备', score: 0.4, margin: 0.1, top5: [], manual: true },
      pinned: true,
    }
    const [out] = mergeBatch([manual], [item(3, box(2, 2, 48, 48))], box(0, 0, 60, 60))
    expect(out.cell?.index).toBe(7)
    expect(out.pinned).toBe(true)
  })

  it('没检出但用户改过的框留下，没改过的删掉', () => {
    const edited: EditBox = { ...item(1, box(0, 0, 50, 50)), hidden: true }
    const plain = item(2, box(60, 60, 90, 90))
    const out = mergeBatch([edited, plain], [], box(0, 0, 100, 100))
    expect(out.map((b) => b.id)).toEqual([1])
  })
})

describe('clampBox', () => {
  it('页面外的坐标被夹回页面内', () => {
    const out = clampBox({ ...box(900, 470, 1160, 640), cls: 0, score: 0 }, 965, 488)
    expect(out).toEqual({ x0: 900, y0: 470, x1: 965, y1: 488, cls: 0, score: 0 })
  })

  it('负坐标夹到 0，且不塌成零宽', () => {
    const out = clampBox({ ...box(-40, -30, -10, -5), cls: 1, score: 0.2 }, 800, 600)
    expect(out.x0).toBe(0)
    expect(out.y0).toBe(0)
    expect(out.x1).toBe(1)
    expect(out.y1).toBe(1)
  })

  it('页面内的框保持原样', () => {
    const src = { ...box(10, 20, 110, 120), cls: 0, score: 0.9 }
    expect(clampBox(src, 800, 600)).toEqual(src)
  })
})
