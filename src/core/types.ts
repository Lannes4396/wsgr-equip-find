export type AssetName = 'detect' | 'classify' | 'library' | 'equip' | 'ort'

export interface AssetEntry {
  file: string
  sha256: string
  bytes: number
}

export interface Manifest {
  version: string
  base?: string
  files: Record<AssetName, AssetEntry>
  detect?: { classes: number; names: Record<string, string> }
  icons?: { dir: string; prefix: string; count: number; bytes?: number; ext?: string }
  generation?: { ckpt_sha?: string; bin_sha256?: string; rows: number; dim: number }
}

export interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
  score: number
  cls: number
}

export interface Candidate {
  index: number
  score: number
  name: string
}

/** 分类结果，不含框：框只存在 EditBox.box 一处。 */
export interface CellInfo {
  index: number
  name: string
  score: number
  margin: number
  top5: Candidate[]
  manual?: boolean
}

export interface EditBox {
  id: number
  box: Box
  cell: CellInfo | null
  /** 结果页的显示状态，标注页与导出忽略。 */
  hidden?: boolean
  pinned?: boolean
}

/** rect = null 表示整页。 */
export interface Batch {
  id: number
  rect: Box | null
}

export interface PageModel {
  id: string
  file: File
  width: number
  height: number
  boxes: EditBox[]
  batches: Batch[]
  /** 标注页的阶段：detect 只改框，classify 只核对装备 */
  phase: 'detect' | 'classify'
}

export interface Hit {
  /** 库中第几行；换装备 id 要经表头的 indices。 */
  slot: number
  score: number
}
