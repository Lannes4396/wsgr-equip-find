import type { Box } from './types'

const cx = (b: Box) => (b.x0 + b.x1) / 2
const cy = (b: Box) => (b.y0 + b.y1) / 2
const bw = (b: Box) => b.x1 - b.x0
const bh = (b: Box) => b.y1 - b.y0

function mean(v: number[]): number {
  return v.reduce((s, x) => s + x, 0) / v.length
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
 * 同一艘船的装备格挨在一起：两框中心相距不足 1.5 倍平均边长就并成一艘船（与
 * EquipmentMatcher 的 GroupIntoSlots 相同）。船按从上到下、再从左到右排；游戏里一个
 * 舰队的船排在同一行，换行即进入下一个舰队，所以相邻两船的纵向间距超过半个船高就
 * 另起一个舰队。容器（cls 2）跨多艘船，不参与合并，跟中心点最近的船走。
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
    if (boxes[i].cls === 2) continue
    for (let j = i + 1; j < n; j += 1) {
      if (boxes[j].cls === 2) continue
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
    if (boxes[i].cls === 2) continue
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
    if (boxes[i].cls !== 2) continue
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
