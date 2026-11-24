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
  row: number
  name: string
  score: number
  margin: number
  top5: Candidate[]
}

export interface EditBox {
  id: number
  box: Box
  cell: CellInfo | null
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
}

export interface Hit {
  row: number
  score: number
}
