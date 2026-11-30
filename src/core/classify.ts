import { resizeRgbChw } from './resize'

export const CLASSIFY_SIZE = 256

/** 下拉最多列这么多候选，免得一整屏都是不像的。 */
export const CAND_LIMIT = 20

/** 相似度低于这个值的不往下拉里放，第一名始终保留。 */
export const CAND_MIN = 0.2

/** 格子图 → [3,256,256] RGB /255，直接拉伸（与训练侧 to_tensor 同口径）。 */
export function cellTensor(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  return resizeRgbChw(rgba, w, h, CLASSIFY_SIZE, CLASSIFY_SIZE)
}
