import type { Box } from '../types'

const MIN_SIDE = 4

function fmt(v: number): string {
  return v.toFixed(6)
}

function clip(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/** 每个框一行 `cls cx cy w h`，按整页宽高归一化；小于 4px 的框不写。 */
export function labelLines(items: { box: Box; cls: number }[], pageW: number, pageH: number): string {
  const lines: string[] = []
  for (const item of items) {
    const b = item.box
    const x0 = clip(b.x0, 0, pageW)
    const y0 = clip(b.y0, 0, pageH)
    const x1 = clip(b.x1, 0, pageW)
    const y1 = clip(b.y1, 0, pageH)
    const w = x1 - x0
    const h = y1 - y0
    if (w < MIN_SIDE || h < MIN_SIDE) continue
    lines.push(
      `${item.cls} ${fmt((x0 + x1) / 2 / pageW)} ${fmt((y0 + y1) / 2 / pageH)} ${fmt(w / pageW)} ${fmt(h / pageH)}`,
    )
  }
  return lines.length ? `${lines.join('\n')}\n` : ''
}

export function countLabelLines(text: string): number {
  return text.split('\n').filter((l) => l.trim()).length
}
