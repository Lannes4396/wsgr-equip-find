import { describe, expect, it } from 'vitest'
import type { Box, Slot } from '../src/core/types'
import type { Grouped } from '../src/core/ships'
import { buildSlotTree, shipKey } from '../src/components/slotTree'

function slot(id: string, x: number, y: number): Slot {
  const box: Box = { x0: x, y0: y, x1: x + 40, y1: y + 40, score: 0.9, cls: 0 }
  return { id, box, cell: null }
}

function grouped(): Grouped {
  const cells = [slot('a', 0, 0), slot('b', 50, 0), slot('c', 0, 50), slot('d', 50, 50)]
  const loose = slot('u1', 300, 300)
  return {
    fleets: [
      { fleet: 0, ships: [{ fleet: 0, ship: 0, rect: { x0: 0, y0: 0, x1: 90, y1: 90, score: 1, cls: 2 }, cells }] },
    ],
    loose: [loose],
    numbers: new Map([
      ['a', { fleet: 0, ship: 0, index: 1 }],
      ['b', { fleet: 0, ship: 0, index: 2 }],
      ['c', { fleet: 0, ship: 0, index: 3 }],
      ['d', { fleet: 0, ship: 0, index: 4 }],
    ]),
  }
}

describe('buildSlotTree 组树', () => {
  it('舰队包船、船包格子，键各自唯一', () => {
    const [fleet] = buildSlotTree(grouped(), new Set(['a', 'b', 'c', 'd', 'u1']))
    expect(fleet.kind).toBe('fleet')
    expect(fleet.label).toBe('舰队 1')
    const ship = fleet.children[0]
    expect(ship.kind).toBe('ship')
    if (ship.kind !== 'ship') throw new Error('应为船')
    expect(ship.label).toBe('舰船 1')
    expect(ship.key).toBe(shipKey(0, 0))
    expect(ship.children.map((cell) => cell.key)).toEqual(['a', 'b', 'c', 'd'])
    expect(ship.children.map((cell) => cell.index)).toEqual([1, 2, 3, 4])
  })

  it('手画框单独一段，序号为空', () => {
    const nodes = buildSlotTree(grouped(), new Set(['a', 'u1']))
    const loose = nodes.find((node) => node.key === 'loose')
    expect(loose?.label).toBe('自己画的框')
    const cell = loose?.children[0]
    expect(cell?.kind).toBe('slot')
    if (cell?.kind !== 'slot') throw new Error('应为格子')
    expect(cell.key).toBe('u1')
    expect(cell.index).toBeNull()
  })

  it('只留显示中的格子，空船与空舰队不出现', () => {
    const nodes = buildSlotTree(grouped(), new Set(['a']))
    const ship = nodes[0].children[0]
    expect(ship.kind).toBe('ship')
    if (ship.kind !== 'ship') throw new Error('应为船')
    expect(ship.children).toHaveLength(1)
    expect(nodes.some((node) => node.key === 'loose')).toBe(false)

    const empty = buildSlotTree(grouped(), new Set())
    expect(empty).toHaveLength(0)
  })
})
