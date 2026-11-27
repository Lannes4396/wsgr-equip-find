import { describe, expect, it } from 'vitest'
import { buildDataset, cropRect, stemOf, type CropSource } from '../src/core/export/package'
import type { Box, CellInfo, EditBox } from '../src/core/types'

const box = (x0: number, y0: number, x1: number, y1: number, cls = 0): Box => ({
  x0,
  y0,
  x1,
  y1,
  score: 0.9,
  cls,
})

const cell = (index: number, name: string): CellInfo => ({
  index,
  name,
  score: 0.9,
  margin: 0.1,
  top5: [],
})

const crops: CropSource = {
  async crop(rect) {
    return new Uint8Array([rect.w, rect.h])
  },
}

const input = (boxes: EditBox[], pageFile = '中文 图.png') => ({
  pages: [
    {
      pageFile,
      width: 200,
      height: 100,
      boxes,
      pageBytes: new Uint8Array([1, 2, 3]),
      crops,
    },
  ],
  library: { path: 'equip.json', sha: 'abc', classes: 774 },
  indexes: new Set([5]),
  classes: 2,
})

describe('cropRect', () => {
  it('取整并裁到页面内', () => {
    expect(cropRect(box(-3, 4, 30.7, 60.2), 100, 80)).toEqual({ x0: 0, y0: 4, w: 31, h: 57 })
  })

  it('完全在页面外返回 null', () => {
    expect(cropRect(box(120, 10, 160, 40), 100, 80)).toBeNull()
  })
})

describe('stemOf', () => {
  it('只去掉扩展名，中文与空格保留', () => {
    expect(stemOf('中文 图.final.png')).toBe('中文 图.final')
  })
})

describe('buildDataset', () => {
  it('页名与 labels 共用原始文件名', async () => {
    const { files, problems } = await buildDataset(
      input([{ id: 1, box: box(0, 0, 50, 40), cell: cell(5, '头盔') }]),
    )
    expect(problems).toEqual([])
    expect(Object.keys(files).sort()).toEqual([
      'cells/中文 图/00.png',
      'cells_gt.json',
      'labels/中文 图.txt',
      'pages/中文 图.png',
    ])
    expect(new TextDecoder().decode(files['labels/中文 图.txt'])).toBe(
      '0 0.125000 0.200000 0.250000 0.400000\n',
    )
    const gt = JSON.parse(new TextDecoder().decode(files['cells_gt.json']))
    expect(gt.records).toEqual([
      { crop: 'cells/中文 图/00.png', page: '中文 图.png', index: 5, name: '头盔' },
    ])
  })

  it('非装备格不进 cells_gt', async () => {
    const { files } = await buildDataset(input([{ id: 1, box: box(0, 0, 50, 40, 1), cell: null }]))
    expect(Object.keys(files).some((k) => k.startsWith('cells/'))).toBe(false)
    const gt = JSON.parse(new TextDecoder().decode(files['cells_gt.json']))
    expect(gt.records).toEqual([])
  })

  it('检查不过时不出文件', async () => {
    const { files, problems } = await buildDataset(input([{ id: 1, box: box(0, 0, 50, 40), cell: null }]))
    expect(files).toEqual({})
    expect(problems.length).toBeGreaterThan(0)
  })

  it('多页合到一个包里', async () => {
    const { files, problems } = await buildDataset({
      pages: [
        {
          pageFile: 'a.png',
          width: 200,
          height: 100,
          boxes: [{ id: 1, box: box(0, 0, 50, 40), cell: cell(5, '头盔') }],
          pageBytes: new Uint8Array([1]),
          crops,
        },
        { pageFile: 'b.png', width: 100, height: 100, boxes: [], pageBytes: new Uint8Array([2]), crops },
      ],
      library: { path: 'equip.json', sha: 'abc', classes: 774 },
      indexes: new Set([5]),
      classes: 2,
    })
    expect(problems).toEqual([])
    expect(Object.keys(files).sort()).toEqual([
      'cells/a/00.png',
      'cells_gt.json',
      'labels/a.txt',
      'labels/b.txt',
      'pages/a.png',
      'pages/b.png',
    ])
    const gt = JSON.parse(new TextDecoder().decode(files['cells_gt.json']))
    expect(gt.records[0].page).toBe('a.png')
  })
})

describe('一份数据集同时给出两种结构', () => {
  it('原图、labels、抠图与清单在同一个包里', async () => {
    const { files, problems } = await buildDataset(
      input([{ id: 1, box: box(0, 0, 50, 40), cell: cell(5, '头盔') }]),
    )
    expect(problems).toEqual([])
    expect(Object.keys(files).sort()).toEqual([
      'cells/中文 图/00.png',
      'cells_gt.json',
      'labels/中文 图.txt',
      'pages/中文 图.png',
    ])
  })

  it('装备格没指定装备就整体不导出', async () => {
    const { files, problems } = await buildDataset(input([{ id: 1, box: box(0, 0, 50, 40), cell: null }]))
    expect(files).toEqual({})
    expect(problems[0]).toContain('还没指定装备')
  })

  it('非装备格判成 -2 时照样收抠图', async () => {
    const { files, problems } = await buildDataset(
      input([{ id: 1, box: box(0, 0, 50, 40, 1), cell: cell(-2, '不是装备') }]),
    )
    expect(problems).toEqual([])
    const gt = JSON.parse(new TextDecoder().decode(files['cells_gt.json']))
    expect(gt.records).toEqual([{ crop: 'cells/中文 图/00.png', page: '中文 图.png', index: -2, name: '不是装备' }])
  })

  it('空格判成 -1 不算装备不在库里', async () => {
    const { problems } = await buildDataset(input([{ id: 1, box: box(0, 0, 50, 40), cell: cell(-1, '空') }]))
    expect(problems).toEqual([])
  })

  it('检测与分类的问题一并报出', async () => {
    const { problems } = await buildDataset(
      input([{ id: 1, box: box(0, 0, 50, 40), cell: cell(999, '不在库里') }]),
    )
    expect(problems).toEqual(['中文 图#1 装备不在库里：id 999'])
  })
})


