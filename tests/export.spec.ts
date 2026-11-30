import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { countLabelLines, labelLines } from '../src/core/export/labels'
import { selfCheck } from '../src/core/export/selfcheck'
import type { Box, CellInfo, Frame, PageModel } from '../src/core/types'
import { useExport } from '../src/composables/export'
import { useModelStore } from '../src/stores/model'
import { useSessionStore } from '../src/stores/session'

const box = (x0: number, y0: number, x1: number, y1: number, cls = 0): Box => ({
  x0,
  y0,
  x1,
  y1,
  score: 0.9,
  cls,
})

const cell = (index: number, name = '头盔'): CellInfo => ({
  index,
  name,
  score: 0.9,
  margin: 0.1,
  cands: [],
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
  const indexes = new Set([5, 9])

  const page = (boxes: { cls: number; index: number | null; box?: Box; label?: string }[]) => [
    {
      stem: 'a',
      width: 100,
      height: 100,
      boxes: boxes.map((b) => ({
        box: b.box ?? box(0, 0, 10, 10),
        cls: b.cls,
        index: b.index,
        label: b.label,
      })),
    },
  ]

  it('三类框都合规时无错误', () => {
    const errs = selfCheck(
      page([
        { cls: 0, index: 5 },
        { cls: 1, index: null },
        { cls: 2, index: null },
      ]),
      indexes,
      3,
    )
    expect(errs).toEqual([])
  })

  it('类别越界时报错', () => {
    const errs = selfCheck(page([{ cls: 3, index: null }]), indexes, 3)
    expect(errs[0]).toMatch(/类别非法/)
  })

  it('装备格没指定装备时报错', () => {
    const errs = selfCheck(page([{ cls: 0, index: null }]), indexes, 3)
    expect(errs[0]).toMatch(/还没指定装备/)
  })

  it('装备不在库里时报错', () => {
    const errs = selfCheck(page([{ cls: 0, index: 7 }]), indexes, 3)
    expect(errs[0]).toMatch(/装备不在库里/)
  })

  it('框太小时报错', () => {
    const errs = selfCheck(
      page([{ cls: 1, index: null, box: box(0, 0, 2, 2) }]),
      indexes,
      3,
    )
    expect(errs[0]).toMatch(/框太小/)
  })

  it('给了标签就按标签写，不再按页内位置', () => {
    const errs = selfCheck(page([{ cls: 0, index: null, label: '自定义2' }]), indexes, 3)
    expect(errs).toEqual(['a#自定义2 装备格还没指定装备'])
  })
})

describe('useExport', () => {
  const frame = (id: string, x0: number, y0: number, cls = 0): Frame => ({
    id,
    box: { ...box(x0, y0, x0 + 50, y0 + 50, cls), score: 0.95 },
  })

  const emptyEdits = () => ({ removed: [], added: [], placed: {}, cells: {} })

  function loaded(over: Partial<PageModel> = {}): PageModel {
    return {
      id: 'p1',
      file: new File([new Uint8Array([1])], 'a.png', { type: 'image/png' }),
      width: 800,
      height: 600,
      detect: [],
      layout: null,
      edits: emptyEdits(),
      ...over,
    }
  }

  function mount(page: PageModel) {
    setActivePinia(createPinia())
    const session = useSessionStore()
    session.pages = [page]
    session.activeId = page.id
    useModelStore().equip = [{ index: 5, name: '头盔', rarity: 0, type: 0 }]
    return useExport()
  }

  /** 两格并排算同一艘船的第 1、2 格；右边远处那格是另一艘船的第 1 格。 */
  const twoShips = loaded({
    detect: [frame('d0', 0, 0), frame('d1', 60, 0), frame('d2', 400, 300)],
    edits: {
      removed: ['d2'],
      added: [{ id: 'u1', box: { ...box(500, 500, 550, 550), score: 1 } }],
      placed: {},
      cells: { d0: cell(5) },
    },
  })

  beforeEach(() => setActivePinia(createPinia()))

  it('查的是显示集合：删掉的框不查，编号按船内，自定义框另编', () => {
    const exporter = mount(twoShips)
    expect(exporter.problems.value).toEqual([
      'a#2 装备格还没指定装备',
      'a#自定义1 装备格还没指定装备',
    ])
  })

  it('文案里的序号能指回那一格', () => {
    const exporter = mount(twoShips)
    expect(exporter.locate('a#2 装备格还没指定装备')).toEqual({ pageId: 'p1', frameId: 'd1' })
    expect(exporter.locate('a#自定义1 装备格还没指定装备')).toEqual({ pageId: 'p1', frameId: 'u1' })
    expect(exporter.locate('a#3 装备格还没指定装备')).toBeNull()
    expect(exporter.locate('没有序号')).toBeNull()
  })

  it('容器按容器序号报错，不占船内编号', () => {
    const exporter = mount(
      loaded({
        detect: [{ id: 'd9', box: box(0, 0, 2, 2, 2) }, frame('d0', 0, 0)],
        edits: { removed: [], added: [], placed: {}, cells: { d0: cell(5) } },
      }),
    )
    expect(exporter.problems.value).toEqual(['a#容器1 框太小：2.0×2.0'])
  })

  it('位置改动按 placed 算，改到太小的框照样被拦下', () => {
    const exporter = mount(
      loaded({
        detect: [frame('d0', 0, 0)],
        edits: {
          removed: [],
          added: [],
          placed: { d0: box(10, 10, 12, 12) },
          cells: { d0: cell(5) },
        },
      }),
    )
    expect(exporter.problems.value).toEqual(['a#1 框太小：2.0×2.0'])
  })

  it('装备格指定了库里没有的装备时报错，序号仍按船内', () => {
    const exporter = mount(
      loaded({
        detect: [frame('d0', 0, 0), frame('d1', 60, 0)],
        edits: { removed: [], added: [], placed: {}, cells: { d1: cell(999, '不在库里') } },
      }),
    )
    expect(exporter.problems.value).toEqual(['a#1 装备格还没指定装备', 'a#2 装备不在库里：id 999'])
  })

  it('每页各算各的编号，页面名不同就不会撞', () => {
    setActivePinia(createPinia())
    const session = useSessionStore()
    const second = loaded({
      id: 'p2',
      file: new File([new Uint8Array([2])], 'b.png', { type: 'image/png' }),
      detect: [frame('e0', 0, 0)],
    })
    session.pages = [loaded({ detect: [frame('d0', 0, 0)] }), second]
    session.activeId = 'p1'
    useModelStore().equip = [{ index: 5, name: '头盔', rarity: 0, type: 0 }]
    const exporter = useExport()
    expect(exporter.problems.value).toEqual([
      'a#1 装备格还没指定装备',
      'b#1 装备格还没指定装备',
    ])
  })
})
