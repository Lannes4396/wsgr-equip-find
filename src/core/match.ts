import { CAND_MIN } from './classify'
import type { Candidate, Hit } from './types'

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
  return order.slice(0, Math.min(k, rows)).map((slot) => ({ slot, score: scores[slot] }))
}

/** 库里某一行最相近的其他行；两边都已 L2 归一化，点积即余弦，自身不参与。 */
export function similarSlots(bank: Float32Array, rows: number, dim: number, slot: number, k: number): Hit[] {
  if (slot < 0 || slot >= rows) throw new Error(`位置 ${slot} 超出范围 0..${rows - 1}`)
  const base = slot * dim
  const out: Hit[] = []
  for (let r = 0; r < rows; r += 1) {
    if (r === slot) continue
    let s = 0
    const other = r * dim
    for (let d = 0; d < dim; d += 1) s += bank[base + d] * bank[other + d]
    out.push({ slot: r, score: s })
  }
  out.sort((a, b) => b.score - a.score)
  return out.slice(0, Math.min(k, out.length))
}
/**
 * 下拉里要列的候选：相似度到下限的都留下，第一名无条件保留，免得下拉空着。
 * 行名由调用方按 slot 取，这一层不认识图鉴结构。
 */
export function pickCandidates(
  hits: readonly Hit[],
  record: (slot: number) => { index: number; name: string },
): Candidate[] {
  return hits
    .filter((hit, i) => i === 0 || hit.score >= CAND_MIN)
    .map((hit) => {
      const rec = record(hit.slot)
      return { index: rec.index, score: hit.score, name: rec.name }
    })
}
