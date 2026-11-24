import { describe, expect, it } from 'vitest'
import { countLabelLines, labelLines } from '../src/core/export/labels'
import { selfCheck } from '../src/core/export/selfcheck'
import type { Box } from '../src/core/types'

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({
  x0,
  y0,
  x1,
  y1,
  score: 0.9,
  cls: 0,
})

describe('labelLines', () => {
  it('按整页宽高归一化，第一列是类别号', () => {
    const text = labelLines([{ box: box(10, 20, 30, 40), cls: 0 }], 200, 400)
    expect(text).toBe('0 0.100000 0.075000 0.100000 0.050000\n')
    expect(countLabelLines(text)).toBe(1)
  })

  it('不同类别各写各的类号', () => {
    const text = labelLines(
      [
        { box: box(0, 0, 10, 10), cls: 0 },
        { box: box(20, 20, 40, 40), cls: 1 },
        { box: box(50, 50, 90, 70), cls: 2 },
      ],
      100,
      100,
    )
    expect(text.split('\n').filter(Boolean).map((l) => l.split(' ')[0])).toEqual(['0', '1', '2'])
  })

  it('越界框先裁到页内', () => {
    const text = labelLines([{ box: box(-10, -10, 10, 10), cls: 0 }], 100, 100)
    expect(text).toBe('0 0.050000 0.050000 0.100000 0.100000\n')
  })

  it('小于 4px 的框不写', () => {
    expect(labelLines([{ box: box(0, 0, 3, 30), cls: 0 }], 100, 100)).toBe('')
  })
})

describe('selfCheck', () => {
  const rows = new Map([
    [5, 0],
    [9, 1],
  ])

  const page = (boxes: { cls: number; index: number | null; row: number | null; box?: Box }[]) => [
    {
      stem: 'a',
      width: 100,
      height: 100,
      boxes: boxes.map((b) => ({ box: b.box ?? box(0, 0, 10, 10), cls: b.cls, index: b.index, row: b.row })),
    },
  ]

  it('三类框都合规时无错误', () => {
    const errs = selfCheck(
      page([
        { cls: 0, index: 5, row: 0 },
        { cls: 1, index: null, row: null },
        { cls: 2, index: null, row: null },
      ]),
      rows,
      3,
    )
    expect(errs).toEqual([])
  })

  it('类别越界时报错', () => {
    const errs = selfCheck(page([{ cls: 3, index: null, row: null }]), rows, 3)
    expect(errs[0]).toMatch(/类别非法/)
  })

  it('装备格没指定装备时报错', () => {
    const errs = selfCheck(page([{ cls: 0, index: null, row: null }]), rows, 3)
    expect(errs[0]).toMatch(/还没指定装备/)
  })

  it('行号与库不一致时报错', () => {
    const errs = selfCheck(page([{ cls: 0, index: 5, row: 7 }]), rows, 3)
    expect(errs[0]).toMatch(/行号与库不一致/)
  })

  it('框太小时报错', () => {
    const errs = selfCheck(
      page([{ cls: 1, index: null, row: null, box: box(0, 0, 2, 2) }]),
      rows,
      3,
    )
    expect(errs[0]).toMatch(/框太小/)
  })
})
