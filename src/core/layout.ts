import { shipClusters } from './ships'
import type { Box } from './types'

/** 宽高比达到这个值就当成一字船（1×4），否则田字船（2×2）。 */
const HORIZONTAL_RATIO = 2.8
/** 尺寸预筛：边长相对全图中位数的窗口，超出就不是格子。 */
const SIZE_MIN = 0.6
const SIZE_MAX = 1.6
/** 舰队切行阈值，乘全图格高中位数。 */
const FLEET_ROW = 0.5
/** 判定"这条边没有位移"的像素容差。 */
const EPS = 1

const cxOf = (b: Box): number => (b.x0 + b.x1) / 2
const cyOf = (b: Box): number => (b.y0 + b.y1) / 2
const wOf = (b: Box): number => b.x1 - b.x0
const hOf = (b: Box): number => b.y1 - b.y0

function medianOf(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** 船内一个格子的槽位：`c` 是舰队里的列，`r` 是行。 */
interface Placed {
  box: Box
  c: number
  r: number
}

interface Ship {
  /** 船的外接矩形：方向判定与船中心都用它。 */
  rect: Box
  horizontal: boolean
  cells: Box[]
}

/** 一支舰队的栅格：位置由 `X0/PX/px` 与 `Y0/py` 决定，尺寸只有 `w`、`h`。 */
interface Grid {
  cols: number
  rows: number
  w: number
  h: number
  px: number
  py: number
  PX: number
  X0: number
  Y0: number
}

function isHorizontal(rect: Box): boolean {
  const h = hOf(rect)
  return h > 0 && wOf(rect) / h >= HORIZONTAL_RATIO
}

function boundsOf(cells: Box[]): Box {
  return {
    x0: Math.min(...cells.map((b) => b.x0)),
    y0: Math.min(...cells.map((b) => b.y0)),
    x1: Math.max(...cells.map((b) => b.x1)),
    y1: Math.max(...cells.map((b) => b.y1)),
    score: medianOf(cells.map((b) => b.score)),
    cls: 2,
  }
}

/**
 * 尺寸预筛：全队尺寸相等，所以全集一个中位数就够。一条边偏了会整框出窗，
 * 这类框留在样本里会把并簇阈值和格尺寸一起带偏。
 */
function keepBySize(cells: Box[]): Box[] {
  if (!cells.length) return []
  const mw = medianOf(cells.map(wOf))
  const mh = medianOf(cells.map(hOf))
  return cells.filter((b) => {
    const w = wOf(b)
    const h = hOf(b)
    return (
      w >= SIZE_MIN * mw &&
      w <= SIZE_MAX * mw &&
      h >= SIZE_MIN * mh &&
      h <= SIZE_MAX * mh
    )
  })
}

/** 从 n 个下标里取 k 个的全部组合。 */
function combinations(n: number, k: number): number[][] {
  const out: number[][] = []
  const pick = (start: number, acc: number[]): void => {
    if (acc.length === k) {
      out.push([...acc])
      return
    }
    for (let i = start; i <= n - (k - acc.length); i += 1) {
      acc.push(i)
      pick(i + 1, acc)
      acc.pop()
    }
  }
  pick(0, [])
  return out
}

/** 一艘船最多 4 格。多出来的框并进来时，取外接矩形最小的四个，其余丢弃。 */
function capCells(cells: Box[]): Box[] {
  if (cells.length <= 4) return cells
  let best = cells.slice(0, 4)
  let bestArea = Number.POSITIVE_INFINITY
  let bestScore = -1
  for (const combo of combinations(cells.length, 4)) {
    const picked = combo.map((i) => cells[i])
    const rect = boundsOf(picked)
    const area = wOf(rect) * hOf(rect)
    const score = picked.reduce((sum, b) => sum + b.score, 0)
    if (area < bestArea - 1e-9 || (area <= bestArea + 1e-9 && score > bestScore)) {
      best = picked
      bestArea = area
      bestScore = score
    }
  }
  return best
}

/** 一簇格子成一艘船：先压到 4 格，再按留下的格子算矩形与方向。 */
function makeShip(cells: Box[]): Ship {
  const kept = capCells(cells)
  const rect = boundsOf(kept)
  return { rect, horizontal: isHorizontal(rect), cells: kept }
}

/** 定船：格子并簇，一簇一船；簇里不足两格定不出方向与尺寸，丢弃。 */
function buildShips(cells: Box[]): Ship[] {
  return shipClusters(cells)
    .filter((cluster) => cluster.boxes.length >= 2)
    .map((cluster) => makeShip(cluster.boxes.map((i) => cells[i])))
}

/** 船中心取矩形的中心：漏检一格时，四格中心的中位数会偏向仍在的那一侧，矩形中心不会。 */
const shipCenterX = (ship: Ship): number => cxOf(ship.rect)
const shipCenterY = (ship: Ship): number => cyOf(ship.rect)

/** 定舰队：按船中心 y 切行，行内按中心 x 排序，序号就是船序 `s`。 */
function fleetsOf(ships: Ship[], h0: number): Ship[][] {
  const sorted = [...ships].sort((a, b) => shipCenterY(a) - shipCenterY(b) || shipCenterX(a) - shipCenterX(b))
  const fleets: Ship[][] = []
  for (const ship of sorted) {
    const fleet = fleets[fleets.length - 1]
    const first = fleet?.[0]
    if (!fleet || !first || Math.abs(shipCenterY(ship) - shipCenterY(first)) >= FLEET_ROW * h0) {
      fleets.push([ship])
      continue
    }
    fleet.push(ship)
  }
  for (const fleet of fleets) fleet.sort((a, b) => shipCenterX(a) - shipCenterX(b))
  return fleets
}

/** 粗槽位：田字按船矩形的中线分四象限，一字按中心 x 排序。 */
function initialSlots(ship: Ship, horizontal: boolean): Placed[] {
  if (horizontal) {
    return [...ship.cells]
      .sort((a, b) => cxOf(a) - cxOf(b))
      .map((box, c) => ({ box, c, r: 0 }))
  }

  const midX = cxOf(ship.rect)
  const midY = cyOf(ship.rect)
  const quarterX = wOf(ship.rect) / 4
  const quarterY = hOf(ship.rect) / 4
  const taken = new Map<string, { placed: Placed; away: number }>()
  for (const box of ship.cells) {
    const c = cxOf(box) >= midX ? 1 : 0
    const r = cyOf(box) >= midY ? 1 : 0
    // 一个象限挤进两个框时是归属错了船，留离象限中心更近的那个；按分数挑会把整列带偏一个节距。
    const away = Math.hypot(cxOf(box) - (midX + (c ? quarterX : -quarterX)), cyOf(box) - (midY + (r ? quarterY : -quarterY)))
    const key = `${r}:${c}`
    const cur = taken.get(key)
    if (!cur || away < cur.away) taken.set(key, { placed: { box, c, r }, away })
  }
  return [...taken.values()].map((item) => item.placed)
}

/** 高斯消元解对称正规方程；列退化时返回 null，由调用方退回中位数。 */
function gauss(m: number[][], v: number[]): number[] | null {
  const n = v.length
  const a = m.map((row, i) => [...row, v[i]])
  for (let col = 0; col < n; col += 1) {
    let pivot = col
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r
    }
    if (Math.abs(a[pivot][col]) < 1e-9) return null
    if (pivot !== col) {
      const swap = a[pivot]
      a[pivot] = a[col]
      a[col] = swap
    }
    for (let r = col + 1; r < n; r += 1) {
      const f = a[r][col] / a[col][col]
      if (!f) continue
      for (let k = col; k <= n; k += 1) a[r][k] -= f * a[col][k]
    }
  }
  const out = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r -= 1) {
    let sum = a[r][n]
    for (let k = r + 1; k < n; k += 1) sum -= a[r][k] * out[k]
    out[r] = sum / a[r][r]
  }
  return out.every(Number.isFinite) ? out : null
}

function leastSquares(rows: number[][], ys: number[]): number[] | null {
  const n = rows[0]?.length ?? 0
  if (!n || rows.length < n) return null
  const ata: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0))
  const aty = new Array<number>(n).fill(0)
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    for (let a = 0; a < n; a += 1) {
      aty[a] += row[a] * ys[i]
      for (let b = 0; b < n; b += 1) ata[a][b] += row[a] * row[b]
    }
  }
  return gauss(ata, aty)
}

interface Sample {
  c: number
  r: number
  s: number
  x: number
  y: number
}

/** x 轴闭合解：`cx = X0 + c*px + s*PX`；只有一艘船时没有 `PX` 一列。 */
function fitX(samples: Sample[], fallbackPx: number, fallbackPX: number): { X0: number; px: number; PX: number } {
  const varyC = samples.some((p) => p.c !== samples[0].c)
  const varyS = samples.some((p) => p.s !== samples[0].s)
  const rows = samples.map((p) => {
    const row = [1]
    if (varyC) row.push(p.c)
    if (varyS) row.push(p.s)
    return row
  })
  const coeffs = leastSquares(rows, samples.map((p) => p.x))
  if (!coeffs) {
    return {
      X0: medianOf(samples.map((p) => p.x - p.c * fallbackPx - p.s * fallbackPX)),
      px: fallbackPx,
      PX: varyS ? fallbackPX : 0,
    }
  }
  let at = 1
  const px = varyC ? coeffs[at++] : fallbackPx
  const PX = varyS ? coeffs[at] : 0
  return { X0: coeffs[0], px, PX }
}

/** 节距小于边长在物理上不可能，按相切处理：固定住它，只把原点与船节距再解一遍。 */
function refitX(samples: Sample[], px: number): { X0: number; PX: number } {
  const varyS = samples.some((p) => p.s !== samples[0].s)
  const ys = samples.map((p) => p.x - p.c * px)
  if (!varyS) return { X0: medianOf(ys), PX: 0 }
  const coeffs = leastSquares(
    samples.map((p) => [1, p.s]),
    ys,
  )
  return coeffs ? { X0: coeffs[0], PX: coeffs[1] } : { X0: medianOf(ys), PX: 0 }
}

/** y 轴：田字解 `cy = Y0 + r*py`，一字只有一行，只解 `Y0`。 */
function fitY(samples: Sample[], fallbackPy: number, h: number): { Y0: number; py: number } {
  const varyR = samples.some((p) => p.r !== samples[0].r)
  if (!varyR) return { Y0: medianOf(samples.map((p) => p.y)), py: h }
  const coeffs = leastSquares(
    samples.map((p) => [1, p.r]),
    samples.map((p) => p.y),
  )
  if (!coeffs) return { Y0: medianOf(samples.map((p) => p.y - p.r * fallbackPy)), py: fallbackPy }
  // 行节距小于格高同样是相切，固定成 h 后重解：中心就是其余观测的均值。
  const py = Math.max(coeffs[1], h)
  if (py === coeffs[1]) return { Y0: coeffs[0], py }
  const ys = samples.map((p) => p.y - p.r * py)
  return { Y0: ys.reduce((sum, v) => sum + v, 0) / ys.length, py }
}

/** 由全队的槽位估计一次栅格：尺寸与节距取中位数当兜底，位置由闭合解给出。 */
function estimate(ships: Ship[], placed: Placed[][], horizontal: boolean): Grid {
  const cols = horizontal ? 4 : 2
  const rows = horizontal ? 1 : 2
  const flat = placed.flat()
  const w = medianOf(flat.map((p) => wOf(p.box)))
  const h = medianOf(flat.map((p) => hOf(p.box)))

  const gapsX: number[] = []
  const spansX: number[] = []
  const gapsY: number[] = []
  for (const list of placed) {
    for (const group of groupBy(list, (p) => p.r).values()) {
      const xs = group.map((p) => cxOf(p.box)).sort((a, b) => a - b)
      for (let i = 1; i < xs.length; i += 1) gapsX.push(xs[i] - xs[i - 1])
      if (xs.length > 1) spansX.push((xs[xs.length - 1] - xs[0]) / (xs.length - 1))
    }
    for (const group of groupBy(list, (p) => p.c).values()) {
      const ys = group.map((p) => cyOf(p.box)).sort((a, b) => a - b)
      for (let i = 1; i < ys.length; i += 1) gapsY.push(ys[i] - ys[i - 1])
    }
  }

  const centers = ships.map((ship) => ({ x: cxOf(ship.rect), y: cyOf(ship.rect) }))
  const gapsShip = centers.slice(1).map((p, i) => p.x - centers[i].x)
  const spansShip = centers.length > 1 ? [(centers[centers.length - 1].x - centers[0].x) / (centers.length - 1)] : []

  const samples: Sample[] = []
  placed.forEach((list, s) => {
    for (const p of list) samples.push({ c: p.c, r: p.r, s, x: cxOf(p.box), y: cyOf(p.box) })
  })

  const medianPx = medianOf([...gapsX, ...spansX])
  const medianPX = medianOf([...gapsShip, ...spansShip])
  const medianPy = medianOf(gapsY)

  let x = fitX(samples, medianPx, medianPX)
  if (x.px < w) {
    const fixed = refitX(samples, w)
    x = { X0: fixed.X0, px: w, PX: fixed.PX }
  }
  const y = fitY(samples, medianPy, h)
  return { cols, rows, w, h, px: x.px, py: y.py, PX: x.PX, X0: x.X0, Y0: y.Y0 }
}

function groupBy<T>(items: T[], key: (item: T) => number): Map<number, T[]> {
  const out = new Map<number, T[]>()
  for (const item of items) {
    const k = key(item)
    const list = out.get(k)
    if (list) list.push(item)
    else out.set(k, [item])
  }
  return out
}

interface Slot {
  c: number
  r: number
  x: number
  y: number
}

function slotOf(grid: Grid, s: number, c: number, r: number): Slot {
  return { c, r, x: grid.X0 + s * grid.PX + c * grid.px, y: grid.Y0 + r * grid.py }
}

/** 四条边里偏离栅格超过 ε 的条数，以及总位移。 */
function costOf(box: Box, slot: Slot, grid: Grid): { moved: number; shift: number } {
  const deltas = [
    box.x0 - (slot.x - grid.w / 2),
    box.x1 - (slot.x + grid.w / 2),
    box.y0 - (slot.y - grid.h / 2),
    box.y1 - (slot.y + grid.h / 2),
  ]
  let moved = 0
  let shift = 0
  for (const delta of deltas) {
    if (Math.abs(delta) > EPS) moved += 1
    shift += Math.abs(delta)
  }
  return { moved, shift }
}

/** 从 0..m-1 里取 n 个的有序组合：每船 4 格对 4 个槽位，最多 24 种。 */
function mappings(n: number, m: number): number[][] {
  const out: number[][] = []
  const used = new Array<boolean>(m).fill(false)
  const cur: number[] = []
  const walk = (): void => {
    if (cur.length === n) {
      out.push([...cur])
      return
    }
    for (let i = 0; i < m; i += 1) {
      if (used[i]) continue
      used[i] = true
      cur.push(i)
      walk()
      cur.pop()
      used[i] = false
    }
  }
  walk()
  return out
}

/** 把一条船的框分配到槽位：按 移动边数 → 总位移 → 分数 的字典序取最小。 */
function assignCells(cells: Box[], s: number, grid: Grid): Placed[] {
  const slots: Slot[] = []
  for (let r = 0; r < grid.rows; r += 1) {
    for (let c = 0; c < grid.cols; c += 1) slots.push(slotOf(grid, s, c, r))
  }
  const n = Math.min(cells.length, slots.length)

  let best: { placed: Placed[]; moved: number; shift: number; score: number } | null = null
  for (const map of mappings(n, slots.length)) {
    let moved = 0
    let shift = 0
    let score = 0
    const placed: Placed[] = []
    for (let i = 0; i < n; i += 1) {
      const slot = slots[map[i]]
      const cost = costOf(cells[i], slot, grid)
      moved += cost.moved
      shift += cost.shift
      score += cells[i].score
      placed.push({ box: cells[i], c: slot.c, r: slot.r })
    }
    const better =
      !best ||
      moved < best.moved ||
      (moved === best.moved && (shift < best.shift || (shift === best.shift && score > best.score)))
    if (better) best = { placed, moved, shift, score }
  }
  return best ? best.placed : []
}

function containerOf(grid: Grid, s: number): Box {
  const left = grid.X0 + s * grid.PX - grid.w / 2
  const top = grid.Y0 - grid.h / 2
  return {
    x0: left,
    y0: top,
    x1: left + (grid.cols - 1) * grid.px + grid.w,
    y1: top + (grid.rows - 1) * grid.py + grid.h,
    score: 1,
    cls: 2,
  }
}

/** 一条舰队的框由栅格重写：每格 ± 半格，容器按公式重算，缺位补 cls0。 */
function writeFleet(fleet: Ship[], placed: Placed[][], grid: Grid): Box[] {
  const out: Box[] = []
  fleet.forEach((_, s) => {
    const made: Box[] = []
    for (let r = 0; r < grid.rows; r += 1) {
      for (let c = 0; c < grid.cols; c += 1) {
        const slot = slotOf(grid, s, c, r)
        const hit = placed[s].find((p) => p.c === c && p.r === r)
        made.push({
          x0: slot.x - grid.w / 2,
          y0: slot.y - grid.h / 2,
          x1: slot.x + grid.w / 2,
          y1: slot.y + grid.h / 2,
          score: 1,
          cls: hit ? hit.box.cls : 0,
        })
      }
    }
    out.push(...made, containerOf(grid, s))
  })
  return out
}

function fleetHorizontal(fleet: Ship[]): boolean {
  const count = fleet.filter((ship) => ship.horizontal).length
  if (count * 2 === fleet.length) return fleet[0].horizontal
  return count * 2 > fleet.length
}

/** 一支舰队一次拟合：粗槽位 → 闭合解 → 分配 → 重估一轮 → 再分配。 */
function fitFleet(fleet: Ship[]): Box[] {
  const horizontal = fleetHorizontal(fleet)
  let placed = fleet.map((ship) => initialSlots(ship, horizontal))
  let grid = estimate(fleet, placed, horizontal)
  placed = fleet.map((ship, s) => assignCells(ship.cells, s, grid))
  grid = estimate(fleet, placed, horizontal)
  placed = fleet.map((ship, s) => assignCells(ship.cells, s, grid))
  return writeFleet(fleet, placed, grid)
}

/**
 * 把检测框修正成游戏布局：尺寸预筛 → 定船 → 定舰队 → 每队解一次栅格 → 写回。
 * 传入的 cls2 不参与：容器由栅格算出，误检的容器不会带出第二个中心。
 * 未归属的框丢弃；传入的框只读，返回值全是新对象。
 */
export function layoutBoxes(input: Box[]): Box[] {
  const cells = keepBySize(input.filter((b) => b.cls !== 2))
  if (!cells.length) return []

  const ships = buildShips(cells)
  if (!ships.length) return []

  const h0 = medianOf(cells.map(hOf))
  const out: Box[] = []
  for (const fleet of fleetsOf(ships, h0)) out.push(...fitFleet(fleet))
  return out
}

