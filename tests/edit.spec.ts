import { describe, expect, it } from 'vitest'
import { clampBox, dropCell, hitTest, keepCells, moveBox, resizeBox, MIN_SIDE } from '../src/core/edit'
import type { Box, CellInfo, Frame } from '../src/core/types'

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({
  x0,
  y0,
  x1,
  y1,
  score: 0.9,
})

const frame = (id: string, b: Box): Frame => ({ id, box: b })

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
  const frames = [frame('d1', box(0, 0, 100, 100)), frame('d2', box(50, 50, 150, 150))]

  it('重叠处取最上层', () => {
    expect(hitTest(frames, 60, 60, 0)?.id).toBe('d2')
  })

  it('空白处返回 null', () => {
    expect(hitTest(frames, 300, 300, 0)).toBeNull()
  })

  it('pad 扩张命中边缘外侧', () => {
    expect(hitTest(frames, -3, 50, 4)?.id).toBe('d1')
  })

  it('容器框罩住格子时取里面那个格子', () => {
    const ship = frame('ship', box(0, 0, 300, 300))
    const cell = frame('cell', box(20, 20, 90, 90))
    expect(hitTest([ship, cell], 50, 50, 0)?.id).toBe('cell')
  })

  it('只落在容器框里的点仍选中容器', () => {
    const ship = frame('ship', box(0, 0, 300, 300))
    const cell = frame('cell', box(20, 20, 90, 90))
    expect(hitTest([ship, cell], 250, 250, 0)?.id).toBe('ship')
  })
})

describe('clampBox', () => {
  it('页面外的坐标被夹回页面内', () => {
    const out = clampBox({ ...box(900, 470, 1160, 640), score: 0 }, 965, 488)
    expect(out).toEqual({ x0: 900, y0: 470, x1: 965, y1: 488, score: 0 })
  })

  it('负坐标夹到 0，且不塌成零宽', () => {
    const out = clampBox({ ...box(-40, -30, -10, -5), score: 0.2 }, 800, 600)
    expect(out.x0).toBe(0)
    expect(out.y0).toBe(0)
    expect(out.x1).toBe(1)
    expect(out.y1).toBe(1)
  })

  it('页面内的框保持原样', () => {
    const src = { ...box(10, 20, 110, 120), score: 0.9 }
    expect(clampBox(src, 800, 600)).toEqual(src)
  })
})

const cell = (index: number): CellInfo => ({ index, name: `装备${index}`, score: 0.9, margin: 0.2, cands: [] })

describe('dropCell', () => {
  it('去掉这一格的分类结果，其余保留', () => {
    const cells = { d1: cell(1), d2: cell(2) }
    const out = dropCell(cells, 'd1')
    expect(Object.keys(out)).toEqual(['d2'])
    expect(cells.d1).toBeDefined()
  })

  it('没有结果时原样返回同一个对象', () => {
    const cells = { d2: cell(2) }
    expect(dropCell(cells, 'd1')).toBe(cells)
  })
})

describe('keepCells', () => {
  const before = [frame('l0', box(0, 0, 40, 40)), frame('l1', box(50, 0, 90, 40))]

  it('位置没变的框接着用缓存', () => {
    const cells = { l0: cell(1), l1: cell(2) }
    const after = [frame('l0', box(0, 0, 40, 40)), frame('l1', box(50, 0, 90, 40))]
    expect(keepCells(cells, before, after)).toEqual(cells)
  })

  it('位置变了的框丢掉缓存，等重新分类', () => {
    const cells = { l0: cell(1), l1: cell(2) }
    const after = [frame('l0', box(0, 2, 40, 42)), frame('l1', box(50, 0, 90, 40))]
    expect(Object.keys(keepCells(cells, before, after))).toEqual(['l1'])
  })

  it('新框集里没有的 id 丢掉缓存', () => {
    const cells = { l0: cell(1), l1: cell(2) }
    expect(Object.keys(keepCells(cells, before, [frame('l0', box(0, 0, 40, 40))]))).toEqual(['l0'])
  })

  it('手画框的缓存不受换框集影响', () => {
    const cells = { u1: cell(3) }
    expect(keepCells(cells, before, [frame('l0', box(0, 5, 40, 45))])).toEqual(cells)
  })

  it('没有旧框集时原样返回，检测层的缓存还能用', () => {
    const cells = { d1: cell(1) }
    expect(keepCells(cells, [], [frame('l0', box(0, 0, 40, 40))])).toBe(cells)
  })
})
