import { resizeRgbChw } from './resize'

export const CLASSIFY_SIZE = 256

/** 格子图 → [3,256,256] RGB /255，直接拉伸（与训练侧 to_tensor 同口径）。 */
export function cellTensor(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  return resizeRgbChw(rgba, w, h, CLASSIFY_SIZE, CLASSIFY_SIZE)
}
