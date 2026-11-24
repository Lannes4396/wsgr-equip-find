const A = -0.75

function cubic(x: number): number {
  const ax = Math.abs(x)
  if (ax <= 1) return (A + 2) * ax * ax * ax - (A + 3) * ax * ax + 1
  if (ax < 2) return A * ax * ax * ax - 5 * A * ax * ax + 8 * A * ax - 4 * A
  return 0
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * 双三次（OpenCV INTER_CUBIC 口径，a = -0.75）直接拉伸到 dw×dh，输出 RGB /255 的 CHW。
 * 用纯 JS 而不是 canvas，是为了和训练侧同一套插值、并且能在单测里对齐。
 */
export function resizeRgbChw(
  rgba: Uint8ClampedArray,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Float32Array {
  const out = new Float32Array(3 * dw * dh)
  const plane = dw * dh
  const sxScale = sw / dw
  const syScale = sh / dh

  const wxTab: Float32Array[] = []
  const ixTab: Int32Array[] = []
  for (let dx = 0; dx < dw; dx += 1) {
    const fx = (dx + 0.5) * sxScale - 0.5
    const x0 = Math.floor(fx)
    const frac = fx - x0
    const w = new Float32Array(4)
    const ix = new Int32Array(4)
    for (let i = 0; i < 4; i += 1) {
      w[i] = cubic(i - 1 - frac)
      ix[i] = clamp(x0 + i - 1, 0, sw - 1)
    }
    wxTab.push(w)
    ixTab.push(ix)
  }

  for (let dy = 0; dy < dh; dy += 1) {
    const fy = (dy + 0.5) * syScale - 0.5
    const y0 = Math.floor(fy)
    const yfrac = fy - y0
    const wy = new Float32Array(4)
    const iy = new Int32Array(4)
    for (let j = 0; j < 4; j += 1) {
      wy[j] = cubic(j - 1 - yfrac)
      iy[j] = clamp(y0 + j - 1, 0, sh - 1)
    }

    for (let dx = 0; dx < dw; dx += 1) {
      const wx = wxTab[dx]
      const ix = ixTab[dx]
      let r = 0
      let g = 0
      let b = 0
      for (let j = 0; j < 4; j += 1) {
        const row = iy[j] * sw * 4
        let rr = 0
        let gg = 0
        let bb = 0
        for (let i = 0; i < 4; i += 1) {
          const s = row + ix[i] * 4
          const w = wx[i]
          rr += rgba[s] * w
          gg += rgba[s + 1] * w
          bb += rgba[s + 2] * w
        }
        r += rr * wy[j]
        g += gg * wy[j]
        b += bb * wy[j]
      }
      const d = dy * dw + dx
      out[d] = clamp(r / 255, 0, 1)
      out[plane + d] = clamp(g / 255, 0, 1)
      out[2 * plane + d] = clamp(b / 255, 0, 1)
    }
  }
  return out
}
