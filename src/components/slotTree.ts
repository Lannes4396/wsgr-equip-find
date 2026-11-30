import type { Grouped } from '@/core/ships'
import type { Slot } from '@/core/types'

/** 树里的一个格子，带船内序号。 */
export type SlotNode = {
  kind: 'slot'
  /** 树里的键，也是框的 id。 */
  key: string
  fleet: number
  ship: number
  /** 船内 1–4；手画框为 null。 */
  index: number | null
  slot: Slot
}

export type ShipNode = {
  kind: 'ship'
  key: string
  label: string
  fleet: number
  ship: number
  children: SlotNode[]
}

/** 舰队与「自己画的框」都是顶层一段，只是后者的孩子直接是格子。 */
export type FleetNode = {
  kind: 'fleet'
  key: string
  label: string
  children: Array<ShipNode | SlotNode>
}

export type TreeNode = FleetNode | ShipNode | SlotNode

export const shipKey = (fleet: number, ship: number): string => `s${fleet}-${ship}`

function slotOf(slot: Slot, groups: Grouped): SlotNode {
  const at = groups.numbers.get(slot.id)
  return {
    kind: 'slot',
    key: slot.id,
    fleet: at?.fleet ?? -1,
    ship: at?.ship ?? -1,
    index: at?.index ?? null,
    slot,
  }
}

/** 列表的树结构：舰队 → 船 → 格子，手画框单独一段。只留当前阈值下看得见的格子。 */
export function buildSlotTree(groups: Grouped, shownIds: ReadonlySet<string>): FleetNode[] {
  const nodes: FleetNode[] = []
  for (const fleet of groups.fleets) {
    const ships: ShipNode[] = []
    for (const ship of fleet.ships) {
      const cells = ship.cells.filter((cell) => shownIds.has(cell.id))
      if (!cells.length) continue
      ships.push({
        kind: 'ship',
        key: shipKey(fleet.fleet, ship.ship),
        label: `舰船 ${ship.ship + 1}`,
        fleet: fleet.fleet,
        ship: ship.ship,
        children: cells.map((cell) => slotOf(cell, groups)),
      })
    }
    if (!ships.length) continue
    nodes.push({ kind: 'fleet', key: `f${fleet.fleet}`, label: `舰队 ${fleet.fleet + 1}`, children: ships })
  }

  const loose = groups.loose.filter((slot) => shownIds.has(slot.id))
  if (loose.length) {
    nodes.push({ kind: 'fleet', key: 'loose', label: '自己画的框', children: loose.map((slot) => slotOf(slot, groups)) })
  }
  return nodes
}
