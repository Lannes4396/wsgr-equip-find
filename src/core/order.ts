import { shipClusters } from './ships'
import type { Box } from './types'

const cx = (b: Box) => (b.x0 + b.x1) / 2
const cy = (b: Box) => (b.y0 + b.y1) / 2
const bw = (b: Box) => b.x1 - b.x0
const bh = (b: Box) => b.y1 - b.y0

function mean(v: number[]): number {
  return v.reduce((s, x) => s + x, 0) / v.length
}

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** 纯几何排序：同一艘船的格子聚组，组间先按行再按列，组内按行内 x。 */
export function refOrder(boxes: Box[]): number[] {
  const n = boxes.length
  if (n <= 1) return boxes.map((_, i) => i)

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
    for (let j = i + 1; j < n; j += 1) {
      const nearX = Math.abs(cx(boxes[i]) - cx(boxes[j])) < 1.5 * ((bw(boxes[i]) + bw(boxes[j])) / 2)
      const nearY = Math.abs(cy(boxes[i]) - cy(boxes[j])) < 1.5 * ((bh(boxes[i]) + bh(boxes[j])) / 2)
      if (nearX && nearY) {
        const ri = find(i)
        const rj = find(j)
        if (ri !== rj) parent[rj] = ri
      }
    }
  }

  const groups = new Map<number, number[]>()
  for (let i = 0; i < n; i += 1) {
    const r = find(i)
    const g = groups.get(r)
    if (g) g.push(i)
    else groups.set(r, [i])
  }

  const groupList = [...groups.values()]
  groupList.sort((g1, g2) => {
    const y1 = Math.min(...g1.map((i) => boxes[i].y0))
    const y2 = Math.min(...g2.map((i) => boxes[i].y0))
    const hh = (mean(g1.map((i) => bh(boxes[i]))) + mean(g2.map((i) => bh(boxes[i])))) / 2
    if (Math.abs(y1 - y2) < 0.5 * hh) {
      const x1 = Math.min(...g1.map((i) => boxes[i].x0))
      const x2 = Math.min(...g2.map((i) => boxes[i].x0))
      return x1 - x2
    }
    return y1 - y2
  })

  const order: number[] = []
  for (const g of groupList) {
    g.sort((i, j) => {
      const hh = (bh(boxes[i]) + bh(boxes[j])) / 2
      if (Math.abs(cy(boxes[i]) - cy(boxes[j])) < 0.5 * hh) return cx(boxes[i]) - cx(boxes[j])
      return cy(boxes[i]) - cy(boxes[j])
    })
    order.push(...g)
  }
  return order
}

/** 有容器类时按容器分组排序：容器排在自己的格子前面，未被覆盖的格子退回几何排序并排在最后。 */
export function containerOrder(boxes: Box[]): number[] {
  const cells: number[] = []
  const conts: number[] = []
  boxes.forEach((b, i) => (b.cls === 2 ? conts : cells).push(i))
  if (!conts.length) return refOrder(boxes)

  const groups = new Map<number, number[]>()
  for (const c of conts) groups.set(c, [])
  const orphans: number[] = []
  for (const i of cells) {
    const hit = conts.find((c) => {
      const b = boxes[c]
      return b.x0 <= cx(boxes[i]) && cx(boxes[i]) <= b.x1 && b.y0 <= cy(boxes[i]) && cy(boxes[i]) <= b.y1
    })
    if (hit === undefined) orphans.push(i)
    else groups.get(hit)!.push(i)
  }

  const cellH = cells.length ? median(cells.map((i) => bh(boxes[i]))) : 0
  const contH = median(conts.map((c) => bh(boxes[c])))

  const ordered = [...conts].sort((a, b) => {
    const ka = Math.round(cy(boxes[a]) / Math.max(1, 0.5 * contH))
    const kb = Math.round(cy(boxes[b]) / Math.max(1, 0.5 * contH))
    return ka !== kb ? ka - kb : cx(boxes[a]) - cx(boxes[b])
  })

  const out: number[] = []
  for (const c of ordered) {
    out.push(c)
    const g = groups.get(c)!
    const ratio = bw(boxes[c]) / Math.max(bh(boxes[c]), 1e-6)
    if (ratio >= 1.6) {
      out.push(...g.sort((i, j) => cx(boxes[i]) - cx(boxes[j])))
      continue
    }
    const tol = 0.5 * (g.length ? median(g.map((i) => bh(boxes[i]))) : cellH)
    const rows: number[][] = []
    for (const i of [...g].sort((i, j) => cy(boxes[i]) - cy(boxes[j]))) {
      const last = rows[rows.length - 1]
      if (last && Math.abs(cy(boxes[i]) - cy(boxes[last[0]])) <= tol) last.push(i)
      else rows.push([i])
    }
    for (const row of rows) out.push(...row.sort((i, j) => cx(boxes[i]) - cx(boxes[j])))
  }
  if (orphans.length) {
    out.push(...refOrder(orphans.map((i) => boxes[i])).map((k) => orphans[k]))
  }
  return out
}

/** 先按舰队与舰船排，舰船内部按容器或几何排序。 */
export function orderBoxes(boxes: Box[]): number[] {
  const order: number[] = []
  for (const cluster of shipClusters(boxes)) {
    const local = cluster.boxes.some((i) => boxes[i].cls === 2)
      ? containerOrder(cluster.boxes.map((i) => boxes[i]))
      : refOrder(cluster.boxes.map((i) => boxes[i]))
    order.push(...local.map((k) => cluster.boxes[k]))
  }
  return order
}

