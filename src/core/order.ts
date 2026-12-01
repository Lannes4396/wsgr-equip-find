import { shipClusters } from './ships'
import type { Box } from './types'

const cx = (b: Box) => (b.x0 + b.x1) / 2
const cy = (b: Box) => (b.y0 + b.y1) / 2
const bw = (b: Box) => b.x1 - b.x0
const bh = (b: Box) => b.y1 - b.y0

function mean(v: number[]): number {
  return v.reduce((s, x) => s + x, 0) / v.length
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

/** 按舰队与舰船排：船由格子并簇得到，船内按行优先、从左到右；cls2 容器不参与分船，排在最后。 */
export function orderBoxes(boxes: Box[]): number[] {
  const cells: number[] = []
  const containers: number[] = []
  boxes.forEach((b, i) => (b.cls === 2 ? containers : cells).push(i))
  const order: number[] = []
  for (const cluster of shipClusters(cells.map((i) => boxes[i]))) {
    const members = cluster.boxes.map((k) => cells[k])
    const local = refOrder(members.map((i) => boxes[i]))
    order.push(...local.map((m) => members[m]))
  }
  return order.concat(containers)
}