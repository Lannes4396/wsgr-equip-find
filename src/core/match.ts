import type { Hit } from './types'

/** 查询向量已 L2 归一化，库行也是，点积即余弦。 */
export function topK(
  query: Float32Array,
  bank: Float32Array,
  rows: number,
  dim: number,
  k: number,
): Hit[] {
  if (query.length !== dim) throw new Error(`查询维度 ${query.length} != 库维度 ${dim}`)
  const scores = new Float32Array(rows)
  for (let r = 0; r < rows; r += 1) {
    const base = r * dim
    let s = 0
    for (let d = 0; d < dim; d += 1) s += query[d] * bank[base + d]
    scores[r] = s
  }
  const order = Array.from({ length: rows }, (_, i) => i)
  order.sort((a, b) => scores[b] - scores[a])
  return order.slice(0, Math.min(k, rows)).map((row) => ({ row, score: scores[row] }))
}
