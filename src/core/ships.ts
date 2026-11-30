import type { Box, FrameId, Slot } from './types'

const cx = (b: Box) => (b.x0 + b.x1) / 2
const cy = (b: Box) => (b.y0 + b.y1) / 2
const bw = (b: Box) => b.x1 - b.x0
const bh = (b: Box) => b.y1 - b.y0
const CONTAINER = 2

function mean(v: number[]): number {
  return v.reduce((s, x) => s + x, 0) / v.length
}

function median(v: number[]): number {
  if (!v.length) return 0
  const s = [...v].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** 一舰船的装备格，以及它在图中的位置：第几个舰队、舰队里的第几条船，都从 0 起。 */
export interface ShipCluster {
  fleet: number
  ship: number
  boxes: number[]
}

/**
 * 把框分成「舰队 → 舰船 → 该舰船上的装备格」。
 *
 * 同一艘船的装备格挨在一起：两框中心相距不足 1.5 倍平均边长就并成一艘船。船按从上到下、
 * 再从左到右排；游戏里一个舰队的船排在同一行，换行即进入下一个舰队，所以相邻两船的
 * 纵向间距超过半个船高就另起一个舰队。容器（cls 2）跨多艘船，不参与合并，跟中心点最近的船走。
 */
export function shipClusters(boxes: Box[]): ShipCluster[] {
  const n = boxes.length
  if (!n) return []

  const parent = Array.from({ length: n }, (_, i) => i)
  const find = (a: number): number => {
    let r = a
    while (parent[r] !== r) r = parent[r]
    while (parent[a] !== r) {
      const next = parent[a]
      parent[a] = r
      a = next
    }
    return r
  }

  for (let i = 0; i < n; i += 1) {
    if (boxes[i].cls === CONTAINER) continue
    for (let j = i + 1; j < n; j += 1) {
      if (boxes[j].cls === CONTAINER) continue
      const nearX = Math.abs(cx(boxes[i]) - cx(boxes[j])) < 1.5 * ((bw(boxes[i]) + bw(boxes[j])) / 2)
      const nearY = Math.abs(cy(boxes[i]) - cy(boxes[j])) < 1.5 * ((bh(boxes[i]) + bh(boxes[j])) / 2)
      if (!nearX || !nearY) continue
      const ri = find(i)
      const rj = find(j)
      if (ri !== rj) parent[rj] = ri
    }
  }

  const buckets = new Map<number, number[]>()
  for (let i = 0; i < n; i += 1) {
    if (boxes[i].cls === CONTAINER) continue
    const r = find(i)
    const list = buckets.get(r)
    if (list) list.push(i)
    else buckets.set(r, [i])
  }

  const ships = [...buckets.values()]
  ships.sort((s1, s2) => {
    const y1 = Math.min(...s1.map((i) => boxes[i].y0))
    const y2 = Math.min(...s2.map((i) => boxes[i].y0))
    if (Math.abs(y1 - y2) < 0.5 * mean(s1.map((i) => bh(boxes[i])))) {
      const x1 = Math.min(...s1.map((i) => boxes[i].x0))
      const x2 = Math.min(...s2.map((i) => boxes[i].x0))
      return x1 - x2
    }
    return y1 - y2
  })

  // 换行即新舰队：与当前舰队首船的纵向差距超过半个船高就另起一个舰队
  const fleetOf: number[] = []
  let fleet = 0
  let fleetStart = 0
  ships.forEach((ship, i) => {
    if (i > 0) {
      const first = ships[fleetStart]
      const y = Math.min(...ship.map((k) => boxes[k].y0))
      const top = Math.min(...first.map((k) => boxes[k].y0))
      const h = mean(first.map((k) => bh(boxes[k])))
      if (Math.abs(y - top) >= 0.5 * h) {
        fleet += 1
        fleetStart = i
      }
    }
    fleetOf.push(fleet)
  })

  const clusters: ShipCluster[] = ships.map((ship, i) => ({
    fleet: fleetOf[i],
    ship: fleetOf.slice(0, i + 1).filter((f) => f === fleetOf[i]).length - 1,
    boxes: ship,
  }))

  for (let i = 0; i < n; i += 1) {
    if (boxes[i].cls !== CONTAINER) continue
    let best = 0
    let bestD = Number.POSITIVE_INFINITY
    ships.forEach((ship, s) => {
      const d = Math.min(...ship.map((k) => Math.hypot(cx(boxes[i]) - cx(boxes[k]), cy(boxes[i]) - cy(boxes[k]))))
      if (d < bestD) {
        bestD = d
        best = s
      }
    })
    clusters[best].boxes.push(i)
  }

  return clusters
}

/** 船内顺序：先分行再从左到右，田字与一字都用同一套规则。 */
function orderCells(cells: Slot[]): Slot[] {
  if (cells.length < 2) return cells
  const rowGap = 0.5 * median(cells.map((s) => bh(s.box)))
  const rows: Slot[][] = []
  const sorted = [...cells].sort((a, b) => cy(a.box) - cy(b.box) || cx(a.box) - cx(b.box))
  for (const cell of sorted) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(cy(cell.box) - cy(row[0].box)) < rowGap) row.push(cell)
    else rows.push([cell])
  }
  return rows.flatMap((row) => row.sort((a, b) => cx(a.box) - cx(b.box)))
}

function bounds(cells: Slot[]): Box {
  const xs = cells.flatMap((s) => [s.box.x0, s.box.x1])
  const ys = cells.flatMap((s) => [s.box.y0, s.box.y1])
  const score = Math.max(...cells.map((s) => s.box.score))
  return {
    x0: Math.min(...xs),
    y0: Math.min(...ys),
    x1: Math.max(...xs),
    y1: Math.max(...ys),
    score,
    cls: CONTAINER,
  }
}

export interface Numbered {
  fleet: number
  ship: number
  /** 船内 1–4，田字按行优先，一字按左到右。 */
  index: number
}

export interface ShipGroup {
  fleet: number
  ship: number
  /** 船的边界矩形，含格子之间的缝。 */
  rect: Box
  /** 船内 1–4 格，已按编号排好。 */
  cells: Slot[]
}

export interface FleetGroup {
  fleet: number
  ships: ShipGroup[]
}

export interface Grouped {
  fleets: FleetGroup[]
  /** 自定义装备：不属于任何船，不编号。 */
  loose: Slot[]
  numbers: Map<FrameId, Numbered>
}

/** 船的格子与边界；容器船用容器自身的矩形当边界，含格子之间的缝。 */
interface RawShip {
  cells: Slot[]
  rect: Box | null
}

/** 中心落在容器矩形（外扩 10%）内就算这艘船的格；判据只用于归属，不写进结果。 */
function insideContainer(cell: Slot, rect: Box): boolean {
  const mx = (rect.x1 - rect.x0) * 0.1
  const my = (rect.y1 - rect.y0) * 0.1
  const x = cx(cell.box)
  const y = cy(cell.box)
  return x >= rect.x0 - mx && x <= rect.x1 + mx && y >= rect.y0 - my && y <= rect.y1 + my
}

/** 有 cls2 容器时一艘船就是一个容器：格子按中心归属，最近的那个优先。 */
function containerShips(cells: Slot[], containers: Box[]): { ships: RawShip[]; rest: Slot[] } {
  const ships: RawShip[] = containers.map((rect) => ({ rect, cells: [] }))
  const rest: Slot[] = []
  for (const cell of cells) {
    let best = -1
    let bestD = Number.POSITIVE_INFINITY
    ships.forEach((ship, i) => {
      if (!ship.rect || !insideContainer(cell, ship.rect)) return
      const d = Math.hypot(cx(cell.box) - cx(ship.rect), cy(cell.box) - cy(ship.rect))
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    if (best < 0) rest.push(cell)
    else ships[best].cells.push(cell)
  }
  return { ships: ships.filter((s) => s.cells.length), rest }
}

/**
 * 显示用的分组：列表层级、画布高亮、清单图三处共用同一套编号。
 * 自定义装备（looseIds 里有）不参与分船，容器框不进任何一组。
 */
export function groupShips(slots: Slot[], looseIds: ReadonlySet<FrameId>): Grouped {
  const loose: Slot[] = []
  const onboard: Slot[] = []
  const containers: Box[] = []
  for (const slot of slots) {
    if (slot.box.cls === CONTAINER) {
      if (!looseIds.has(slot.id)) containers.push(slot.box)
      continue
    }
    if (looseIds.has(slot.id)) loose.push(slot)
    else onboard.push(slot)
  }

  const numbered = containers.length
    ? containerShips(onboard, containers)
    : { ships: [] as RawShip[], rest: onboard }
  const raw: RawShip[] = [...numbered.ships]
  for (const cluster of shipClusters(numbered.rest.map((s) => s.box))) {
    raw.push({ cells: cluster.boxes.map((i) => numbered.rest[i]), rect: null })
  }

  raw.sort((a, b) => {
    const y1 = Math.min(...a.cells.map((c) => c.box.y0))
    const y2 = Math.min(...b.cells.map((c) => c.box.y0))
    if (Math.abs(y1 - y2) < 0.5 * mean(a.cells.map((c) => bh(c.box)))) {
      return Math.min(...a.cells.map((c) => c.box.x0)) - Math.min(...b.cells.map((c) => c.box.x0))
    }
    return y1 - y2
  })

  // 换行即新舰队：与当前舰队首船的顶边差距超过半个船高就另起一个舰队
  const fleetOf: number[] = []
  let fleet = 0
  let fleetStart = 0
  raw.forEach((ship, i) => {
    const first = raw[fleetStart]
    const y = Math.min(...ship.cells.map((c) => c.box.y0))
    const top = Math.min(...first.cells.map((c) => c.box.y0))
    const h = mean(first.cells.map((c) => bh(c.box)))
    if (i > 0 && Math.abs(y - top) >= 0.5 * h) {
      fleet += 1
      fleetStart = i
    }
    fleetOf.push(fleet)
  })

  const numbers = new Map<FrameId, Numbered>()
  const fleets: FleetGroup[] = []

  raw.forEach((ship, i) => {
    const cells = orderCells(ship.cells)
    if (!cells.length) return
    const fleet = fleetOf[i]
    const shipIndex = fleetOf.slice(0, i + 1).filter((f) => f === fleet).length - 1
    cells.forEach((cell, k) => numbers.set(cell.id, { fleet, ship: shipIndex, index: k + 1 }))
    let group = fleets.find((f) => f.fleet === fleet)
    if (!group) {
      group = { fleet, ships: [] }
      fleets.push(group)
    }
    group.ships.push({ fleet, ship: shipIndex, rect: ship.rect ?? bounds(cells), cells })
  })

  fleets.sort((a, b) => a.fleet - b.fleet)
  for (const fleet of fleets) fleet.ships.sort((a, b) => a.ship - b.ship)
  return { fleets, loose, numbers }
}
