import type { Box } from './types'

/**
 * 按游戏里的编队规则查一遍框：一艘船是 2×2 或 1×4 的格子，外面套一个容器；
 * 一个舰队排成一行，最多 6 艘。检测器给出的框与这套先验不一致的地方列出来，
 * 由人判断是漏检还是误检。
 */
export interface PriorHint {
  kind: 'missing' | 'extra' | 'stray' | 'crowd'
  text: string
  /** 已有的框：点一下能选中它。 */
  boxId?: number
  /** 推算出来的空位：只画虚线。 */
  rect?: Box
}

function center(b: Box): { x: number; y: number } {
  return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }
}

function inside(p: { x: number; y: number }, b: Box): boolean {
  return p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1
}

function width(b: Box): number {
  return b.x1 - b.x0
}

function height(b: Box): number {
  return b.y1 - b.y0
}

/** 田字是 2×2、一字是 1×4，按容器的宽高比分辨。 */
function gridOf(cont: Box): { cols: number; rows: number } {
  return width(cont) >= 1.6 * height(cont) ? { cols: 4, rows: 1 } : { cols: 2, rows: 2 }
}

function cellAt(cont: Box, cols: number, rows: number, col: number, row: number): Box {
  const cw = width(cont) / cols
  const ch = height(cont) / rows
  return { x0: cont.x0 + col * cw, y0: cont.y0 + row * ch, x1: cont.x0 + (col + 1) * cw, y1: cont.y0 + (row + 1) * ch, cls: 0, score: 0 }
}

function median(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function priorHints(boxes: Box[], idOf?: (b: Box) => number | undefined): PriorHint[] {
  const containers = boxes.filter((b) => b.cls === 2)
  const slots = boxes.filter((b) => b.cls === 0 || b.cls === 1)
  const id = (b: Box): number | undefined => idOf?.(b)
  const hints: PriorHint[] = []
  const owned = new Set<Box>()

  for (const cont of containers) {
    const mine = slots.filter((s) => inside(center(s), cont))
    for (const s of mine) owned.add(s)
    const { cols, rows } = gridOf(cont)
    const per = cols * rows

    if (mine.length > per) {
      hints.push({
        kind: 'extra',
        text: `这个框里有 ${mine.length} 个格，应该是 ${per} 个`,
        boxId: id(mine[per]),
      })
    }

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const cell = cellAt(cont, cols, rows, col, row)
        if (mine.some((s) => inside(center(s), cell))) continue
        hints.push({ kind: 'missing', text: '缺一格', rect: cell, boxId: id(cont) })
      }
    }
  }

  // 落在容器外的装备格：按中心点距离连成一船，凑不出 2×2 的单独列出来。
  // 非装备格不参与：它本来就不进结果，单独提示只是噪声。
  const loose = slots.filter((s) => !owned.has(s) && s.cls === 0)
  const taken = new Set<Box>()
  for (const seed of loose) {
    if (taken.has(seed)) continue
    const group: Box[] = [seed]
    taken.add(seed)
    for (let i = 0; i < group.length; i += 1) {
      for (const other of loose) {
        if (taken.has(other) || !near(group[i], other)) continue
        taken.add(other)
        group.push(other)
      }
    }
    hints.push({
      kind: 'stray',
      text: group.length === 1 ? '这个装备格不在任何船里' : `这 ${group.length} 个装备格不在任何船里`,
      boxId: id(group[0]),
    })
  }

  // 一个舰队排一行，最多 6 艘；同排的船按顶部对齐
  if (containers.length > 1) {
    const h = median(containers.map(height))
    const rowsOf: Box[][] = []
    for (const cont of [...containers].sort((a, b) => a.y0 - b.y0)) {
      const row = rowsOf.find((r) => Math.abs(r[0].y0 - cont.y0) < 0.5 * h)
      if (row) row.push(cont)
      else rowsOf.push([cont])
    }
    for (const row of rowsOf) {
      if (row.length > 6) hints.push({ kind: 'crowd', text: `这一排有 ${row.length} 艘船`, boxId: id(row[6]) })
    }
  }

  return hints
}

/** 两条中心点相距不到平均边长 1.5 倍就算同一条船，与切分时的判定一致。 */
function near(a: Box, b: Box): boolean {
  const pa = center(a)
  const pb = center(b)
  const dx = Math.abs(pa.x - pb.x)
  const dy = Math.abs(pa.y - pb.y)
  return dx < ((width(a) + width(b)) / 2) * 1.5 && dy < ((height(a) + height(b)) / 2) * 1.5
}

/** 一行话，放在检查条上。 */
export function hintSummary(hints: PriorHint[]): string {
  const count = (kind: PriorHint['kind']) => hints.filter((h) => h.kind === kind).length
  const parts: string[] = []
  const missing = count('missing')
  const extra = count('extra')
  const stray = count('stray')
  const crowd = count('crowd')
  if (missing) parts.push(`缺 ${missing} 格`)
  if (extra) parts.push(`${extra} 个框格数不对`)
  if (stray) parts.push(`${stray} 处不在船里`)
  if (crowd) parts.push(`${crowd} 排超过 6 艘`)
  return parts.join(' · ')
}
