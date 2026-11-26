export const TILE = 640
export const OVERLAP = 0.25
export const PAD = 114

export interface Tile {
  x0: number
  y0: number
  x1: number
  y1: number
}

function axis(len: number, step: number): number[] {
  const out: number[] = []
  for (let i = 0; i < Math.max(1, len - TILE + 1); i += step) out.push(i)
  if (out[out.length - 1] + TILE < len) out.push(len - TILE)
  return out
}

export function tilesFor(w: number, h: number): Tile[] {
  if (w <= TILE && h <= TILE) return [{ x0: 0, y0: 0, x1: w, y1: h }]
  const step = Math.max(1, Math.floor(TILE * (1 - OVERLAP)))
  const out: Tile[] = []
  for (const y of axis(h, step)) {
    for (const x of axis(w, step)) {
      out.push({ x0: x, y0: y, x1: Math.min(x + TILE, w), y1: Math.min(y + TILE, h) })
    }
  }
  return out
}

/**
 * 左上对齐、右下补 114 灰，转 RGB /255 的 CHW 张量。
 *
 * `stride` 是源缓冲每行的像素数，与 `w` 不同时（从固定尺寸的画布上取小块）必须显式传入，
 * 否则按 `w` 取行会把图像斜切。
 */
export function padChw(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  size = TILE,
  pad = PAD,
  stride = w,
): Float32Array {
  const out = new Float32Array(3 * size * size)
  out.fill(pad / 255)
  const plane = size * size
  for (let y = 0; y < h; y += 1) {
    const src = y * stride * 4
    const dst = y * size
    for (let x = 0; x < w; x += 1) {
      const s = src + x * 4
      const d = dst + x
      out[d] = rgba[s] / 255
      out[plane + d] = rgba[s + 1] / 255
      out[2 * plane + d] = rgba[s + 2] / 255
    }
  }
  return out
}
