import type { Box } from './types'

/** 修正后的整份框集：每艘船四个格子按行优先排好，紧跟它的容器框。 */
export interface LayoutResult {
  boxes: Box[]
}

/** 中位数绝对偏差换算成正态分布尺度用的常数。 */
const SCALE = 1.4826
const OUTLIER = 3 * SCALE
/** 宽高比达到这个值就当成一字船（1×4），否则田字船（2×2）。 */
const HORIZONTAL_RATIO = 2.8
const MARGIN = 0.1
/** 同一排的船中心只差几个亚像素，MAD 会趋近 0，给尺度设个下限免得对齐的船被判离群。 */
const MIN_SPREAD = 1
/**
 * 尺寸判定不用 MAD：同一份截图里格子边长本来就几乎相等，MAD 会塌到 0，
 * 几像素的正常抖动就被当成离群删掉。改用相对中位边长的窗口。
 */
const CELL_MIN = 0.6
const CELL_MAX = 1.6
/** 同一排的船大小更一致，窗口收得更紧。 */
const SHIP_MIN = 0.8
const SHIP_MAX = 1.25

const cxOf = (b: Box): number => (b.x0 + b.x1) / 2
const cyOf = (b: Box): number => (b.y0 + b.y1) / 2
const wOf = (b: Box): number => b.x1 - b.x0
const hOf = (b: Box): number => b.y1 - b.y0
const edgeOf = (b: Box): number => (wOf(b) + hOf(b)) / 2

function median(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function mad(values: number[], center: number): number {
  if (!values.length) return 0
  return median(values.map((v) => Math.abs(v - center)))
}

/** MAD 为 0 时没有可比尺度，任何抖动都会被判成离群，所以只按正尺度淘汰。 */
function isOutlier(value: number, center: number, spread: number): boolean {
  return spread > 0 && Math.abs(value - center) > OUTLIER * spread
}

/** 尺寸是否偏离中位数太远：跳出一倍多才不是同一个格子或同一排的船。 */
function offSize(value: number, center: number, min: number, max: number): boolean {
  return value < min * center || value > max * center
}

/** 船内一个格子的位置：全局列由船的列号与船内列号合成，行只有船内行号。 */
interface Slotted {
  box: Box
  col: number
  row: number
}

interface Ship {
  /** 判定归属用的船容器矩形：cls2 用自己的矩形，并查集出来的船用簇的外接矩形。 */
  rect: Box
  horizontal: boolean
  /** 归属到这条船、还没排格位的框。 */
  raw: Box[]
  cells: Slotted[]
}

function isHorizontal(rect: Box): boolean {
  const h = hOf(rect)
  return h > 0 && wOf(rect) / h >= HORIZONTAL_RATIO
}

function insideMargin(cell: Box, rect: Box): boolean {
  const dx = MARGIN * wOf(rect)
  const dy = MARGIN * hOf(rect)
  const x = cxOf(cell)
  const y = cyOf(cell)
  return x >= rect.x0 - dx && x <= rect.x1 + dx && y >= rect.y0 - dy && y <= rect.y1 + dy
}

/**
 * 按「中心欧氏距离小于 1.5 倍平均边长」把格子并成簇。
 * 先按中心 x 排序再只比较可能落在阈值内的邻居，避免全表两两比较。
 */
function clustersOf(cells: Box[]): Box[][] {
  const n = cells.length
  if (!n) return []

  const parent = Array.from({ length: n }, (_, i) => i)
  const find = (start: number): number => {
    let root = start
    while (parent[root] !== root) root = parent[root]
    let cur = start
    while (parent[cur] !== root) {
      const next = parent[cur]
      parent[cur] = root
      cur = next
    }
    return root
  }

  const order = cells.map((_, i) => i).sort((a, b) => cxOf(cells[a]) - cxOf(cells[b]))
  const reach = 1.5 * Math.max(...cells.map(edgeOf))

  for (let a = 0; a < n; a += 1) {
    const i = order[a]
    for (let b = a + 1; b < n; b += 1) {
      const j = order[b]
      if (cxOf(cells[j]) - cxOf(cells[i]) >= reach) break
      const limit = 1.5 * ((edgeOf(cells[i]) + edgeOf(cells[j])) / 2)
      const gap = Math.hypot(cxOf(cells[i]) - cxOf(cells[j]), cyOf(cells[i]) - cyOf(cells[j]))
      if (gap >= limit) continue
      const ri = find(i)
      const rj = find(j)
      if (ri !== rj) parent[rj] = ri
    }
  }

  const buckets = new Map<number, Box[]>()
  for (let i = 0; i < n; i += 1) {
    const root = find(i)
    const list = buckets.get(root)
    if (list) list.push(cells[i])
    else buckets.set(root, [cells[i]])
  }
  return [...buckets.values()]
}

/** 簇的框数不是 2..4、或宽高比不在该方向的合理区间时，整簇不算船。 */
function shipFromCluster(cluster: Box[]): Ship | null {
  if (cluster.length < 2 || cluster.length > 4) return null
  const h = Math.max(...cluster.map((b) => b.y1)) - Math.min(...cluster.map((b) => b.y0))
  const w = Math.max(...cluster.map((b) => b.x1)) - Math.min(...cluster.map((b) => b.x0))
  if (h <= 0) return null

  const ratio = w / h
  const horizontal = ratio >= HORIZONTAL_RATIO
  const low = horizontal ? 1.5 : 0.7
  const high = horizontal ? 8 : HORIZONTAL_RATIO
  if (ratio < low || ratio > high) return null

  const rect: Box = {
    x0: Math.min(...cluster.map((b) => b.x0)),
    y0: Math.min(...cluster.map((b) => b.y0)),
    x1: Math.max(...cluster.map((b) => b.x1)),
    y1: Math.max(...cluster.map((b) => b.y1)),
    score: median(cluster.map((b) => b.score)),
    cls: 2,
  }
  return { rect, horizontal, raw: [], cells: [] }
}

/** 定船：cls2 各成一艘，剩下的格子按簇成船，再按容器外扩 10% 分配归属。 */
function buildShips(input: Box[]): Ship[] {
  const containers: Box[] = []
  const cells: Box[] = []
  for (const box of input) (box.cls === 2 ? containers : cells).push(box)

  const ships: Ship[] = containers.map((box) => ({
    rect: box,
    horizontal: isHorizontal(box),
    raw: [],
    cells: [],
  }))

  const free = cells.filter((b) => !containers.some((c) => insideMargin(b, c)))
  const banned = new Set<Box>()
  for (const cluster of clustersOf(free)) {
    const ship = shipFromCluster(cluster)
    if (!ship) {
      for (const box of cluster) banned.add(box)
      continue
    }
    ships.push(ship)
  }

  for (const box of cells) {
    if (banned.has(box)) continue
    let best: Ship | null = null
    let bestD = Number.POSITIVE_INFINITY
    for (const ship of ships) {
      if (!insideMargin(box, ship.rect)) continue
      const d = Math.hypot(cxOf(box) - cxOf(ship.rect), cyOf(box) - cyOf(ship.rect))
      if (d < bestD) {
        bestD = d
        best = ship
      }
    }
    if (best) best.raw.push(box)
  }

  return ships.filter((s) => s.raw.length > 0)
}

/**
 * 船内格位：田字按容器中线分成 2×2，一字按中心 x 的节距取整成 0..3。
 * 一字船缺一格时相邻差会翻倍，此时用最小差还原真实节距，否则靠右的格子会左移一格。
 */
function placeCells(ship: Ship): void {
  if (ship.horizontal) {
    const sorted = [...ship.raw].sort((a, b) => cxOf(a) - cxOf(b))
    const diffs = sorted.slice(1).map((b, i) => cxOf(b) - cxOf(sorted[i]))
    const minDiff = diffs.length ? Math.min(...diffs) : 0
    let pitch = median(diffs)
    if (minDiff > 0 && Math.max(...diffs) > 1.6 * minDiff) pitch = minDiff
    if (!(pitch > 0)) pitch = wOf(ship.rect) / 4
    if (!(pitch > 0)) pitch = 1

    const placed: Slotted[] = []
    let prev = -1
    for (const box of sorted) {
      const col = Math.max(prev + 1, Math.round((cxOf(box) - cxOf(sorted[0])) / pitch), 0)
      if (col > 3) continue
      prev = col
      placed.push({ box, col, row: 0 })
    }
    ship.cells = placed
    return
  }

  const midX = cxOf(ship.rect)
  const midY = cyOf(ship.rect)
  const taken = new Map<string, Slotted>()
  for (const box of ship.raw) {
    const col = cxOf(box) >= midX ? 1 : 0
    const row = cyOf(box) >= midY ? 1 : 0
    const key = `${row}:${col}`
    const cur = taken.get(key)
    // 同一个格位被两个框争用时只留更可信的那一个，另一个等于排不进船。
    if (!cur || box.score > cur.box.score) taken.set(key, { box, col, row })
  }
  ship.cells = [...taken.values()]
}

/** 定舰队：先按顶部 y 切行，再按船中心 y 的 MAD 复核，离群的船单独成队。 */
function fleetsOf(ships: Ship[]): Ship[][] {
  const sorted = [...ships].sort((a, b) => a.rect.y0 - b.rect.y0 || a.rect.x0 - b.rect.x0)
  const rows: Ship[][] = []

  for (const ship of sorted) {
    const current = rows[rows.length - 1]
    const first = current && current[0]
    if (current && first && Math.abs(ship.rect.y0 - first.rect.y0) < 0.5 * hOf(first.rect)) {
      current.push(ship)
      continue
    }
    rows.push([ship])
  }

  // 逐船入队时就复核会让结果随输入顺序变化，所以等一整排都归好队再看谁偏离行中心。
  const fleets: Ship[][] = []
  for (const row of rows) {
    if (row.length < 3) {
      fleets.push(row)
      continue
    }
    const centers = row.map((s) => cyOf(s.rect))
    const center = median(centers)
    const spread = Math.max(mad(centers, center), MIN_SPREAD)
    const kept: Ship[] = []
    for (const ship of row) {
      if (isOutlier(cyOf(ship.rect), center, spread)) fleets.push([ship])
      else kept.push(ship)
    }
    if (kept.length > 0) fleets.push(kept)
  }

  return fleets
}

/** 舰队方向取多数；平分时按第一艘，保证结果与输入顺序无关但有确定的落点。 */
function fleetHorizontal(ships: Ship[]): boolean {
  const count = ships.filter((s) => s.horizontal).length
  if (count * 2 === ships.length) return ships[0].horizontal
  return count * 2 > ships.length
}

/** 格子尺寸离群：同舰队同方向的格子共用一套中位数，偏离中位边长太多的不算格子。 */
function dropCellOutliers(fleet: Ship[]): void {
  const groups = new Map<boolean, Slotted[]>()
  for (const ship of fleet) {
    for (const cell of ship.cells) {
      const list = groups.get(ship.horizontal)
      if (list) list.push(cell)
      else groups.set(ship.horizontal, [cell])
    }
  }

  const dropped = new Set<Slotted>()
  for (const group of groups.values()) {
    const center = median(group.map((c) => edgeOf(c.box)))
    for (const cell of group) {
      if (offSize(edgeOf(cell.box), center, CELL_MIN, CELL_MAX)) dropped.add(cell)
    }
  }

  if (!dropped.size) return
  for (const ship of fleet) ship.cells = ship.cells.filter((c) => !dropped.has(c))
}

/** 尺寸离群的格子先剔掉：它们会把并簇阈值、格位争用和格尺寸中位数一起带偏，留着也排不进网格。 */
function dropSizeOutliers(cells: Box[]): Box[] {
  const center = median(cells.map(edgeOf))
  return cells.filter((b) => !offSize(edgeOf(b), center, CELL_MIN, CELL_MAX))
}

/** 船宽或船高离群的整艘丢弃。 */
function dropShipOutliers(fleet: Ship[]): Ship[] {
  const cw = median(fleet.map((s) => wOf(s.rect)))
  const ch = median(fleet.map((s) => hOf(s.rect)))
  return fleet.filter(
    (s) =>
      !offSize(wOf(s.rect), cw, SHIP_MIN, SHIP_MAX) && !offSize(hOf(s.rect), ch, SHIP_MIN, SHIP_MAX),
  )
}

/** 相邻船间距偏离中位数 1.5 倍以上时，丢该间距右侧的船；返回按中心 x 排好的船列。 */
function dropBySpacing(fleet: Ship[]): Ship[] {
  const byX = [...fleet].sort((a, b) => cxOf(a.rect) - cxOf(b.rect))
  const gaps = byX.slice(1).map((s, i) => cxOf(s.rect) - cxOf(byX[i].rect))
  const center = median(gaps)
  if (!(center > 0)) return byX

  const dropped = new Set<Ship>()
  gaps.forEach((gap, i) => {
    if (Math.abs(gap - center) > 1.5 * center) dropped.add(byX[i + 1])
  })
  return byX.filter((s) => !dropped.has(s))
}

/** 按列号/行号取中位数定轴线，缺列缺行用最近已有轴心加节距外推。 */
function axisCenters(groups: number[][], fallbackPitch: number): number[] {
  const known: { index: number; center: number }[] = []
  groups.forEach((values, index) => {
    if (values.length) known.push({ index, center: median(values) })
  })
  if (!known.length) return groups.map(() => 0)

  const steps: number[] = []
  for (let i = 1; i < known.length; i += 1) {
    const step = known[i].index - known[i - 1].index
    if (step <= 0) continue
    const delta = (known[i].center - known[i - 1].center) / step
    if (delta > 0) steps.push(delta)
  }
  const pitch = steps.length ? median(steps) : fallbackPitch

  return groups.map((_, index) => {
    let near = known[0]
    for (const item of known) {
      if (Math.abs(item.index - index) < Math.abs(near.index - index)) near = item
    }
    return near.center + (index - near.index) * pitch
  })
}

/** 一个舰队一次拟合：定轴线、统一格尺寸、补齐空位，再按船写回四格与容器框。 */
function fitFleet(fleet: Ship[]): Box[] {
  const horizontal = fleetHorizontal(fleet)
  const colsPerShip = horizontal ? 4 : 2
  const rowsPerShip = horizontal ? 1 : 2
  // 舰队方向与船自己的方向不一致时，排不进这队网格的格子不参与拟合
  const placed = fleet.map((ship) => ship.cells.filter((c) => c.col < colsPerShip && c.row < rowsPerShip))
  const usable = fleet.flatMap((ship, i) => (placed[i].length ? [{ ship, cells: placed[i] }] : []))
  const cells = usable.flatMap((u) => u.cells)
  if (!cells.length) return []

  const cellW = median(cells.map((c) => wOf(c.box)))
  const cellH = median(cells.map((c) => hOf(c.box)))
  const colValues: number[][] = Array.from({ length: usable.length * colsPerShip }, () => [])
  const rowValues: number[][] = Array.from({ length: rowsPerShip }, () => [])

  usable.forEach((u, index) => {
    for (const cell of u.cells) {
      colValues[index * colsPerShip + cell.col].push(cxOf(cell.box))
      rowValues[cell.row].push(cyOf(cell.box))
    }
  })

  const colCenters = axisCenters(colValues, cellW * 1.15)
  const rowCenters = axisCenters(rowValues, cellH * 1.15)

  // 修正后的框由几何先验决定，没有检测置信度可言，一律记 1：原本分数低但确实存在的
  // 格子（比如被置信度过滤掉的 cls1）修正后照样要出现在列表里。
  const out: Box[] = []
  usable.forEach((u, index) => {
    const made: Box[] = []
    for (let row = 0; row < rowsPerShip; row += 1) {
      for (let col = 0; col < colsPerShip; col += 1) {
        const x = colCenters[index * colsPerShip + col]
        const y = rowCenters[row]
        const existing = u.cells.find((c) => c.col === col && c.row === row)
        made.push({
          x0: x - cellW / 2,
          y0: y - cellH / 2,
          x1: x + cellW / 2,
          y1: y + cellH / 2,
          score: 1,
          cls: existing ? existing.box.cls : 0,
        })
      }
    }
    out.push(...made)
    out.push({
      x0: Math.min(...made.map((b) => b.x0)),
      y0: Math.min(...made.map((b) => b.y0)),
      x1: Math.max(...made.map((b) => b.x1)),
      y1: Math.max(...made.map((b) => b.y1)),
      score: 1,
      cls: 2,
    })
  })
  return out
}

/**
 * 把检测框修正成游戏布局：定船 → 定舰队 → 排除离群 → 每队拟合一次网格 → 写回。
 * 排不进船、被判离群的格子不输出，等于删除；传入的框只读，返回值全是新对象。
 */
export function layoutBoxes(input: Box[]): Box[] {
  const cells = input.filter((b) => b.cls !== 2)
  const kept = new Set(dropSizeOutliers(cells))
  const ships = buildShips(input.filter((b) => b.cls === 2 || kept.has(b)))
  if (!ships.length) return []
  for (const ship of ships) placeCells(ship)

  const out: Box[] = []
  for (const fleet of fleetsOf(ships)) {
    dropCellOutliers(fleet)
    const kept = dropBySpacing(dropShipOutliers(fleet)).filter((s) => s.cells.length > 0)
    out.push(...fitFleet(kept))
  }
  return out
}
