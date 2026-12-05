export type AssetName = 'detect' | 'classify' | 'library' | 'equip' | 'ort'

export interface AssetEntry {
  file: string
  sha256: string
  /** 解压后的内容大小，进度与完整性校验按它算。 */
  bytes: number
  /** 线上实际传输的字节数（发布时预压缩过就小于 bytes），没有这个字段时按 bytes 算。 */
  packed?: number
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
}

export interface Candidate {
  index: number
  score: number
  name: string
}

/** 分类结果，不含框：框只在 Frame 上存一处。 */
export interface CellInfo {
  index: number
  name: string
  score: number
  margin: number
  /** 相似度不低于候选下限的前若干件，第一个就是当前这一格的结果；按相似度从高到低。 */
  cands: Candidate[]
  /** 用户在图鉴里指定的装备，重跑分类时保留。 */
  manual?: boolean
}

/**
 * 框的 id 带来源前缀：`d` 检测层、`l` 布局层、`u` 自定义装备。
 * 布局层整份替换检测层时 id 不重合，删掉检测框的记录不会误伤布局框。
 */
export type FrameId = string

export interface Frame {
  id: FrameId
  box: Box
}

/** 显示用的一格：工作集里的框，加上它的分类结果（没分类就是 null）。 */
export interface Slot extends Frame {
  cell: CellInfo | null
}

/** 用户动作。工作集本身只读，所有改动叠在这上面。 */
export interface Edits {
  removed: FrameId[]
  /** 自定义装备，不参与编号，也不馈入按游戏布局修正。 */
  added: Frame[]
  placed: Record<FrameId, Box>
  cells: Record<FrameId, CellInfo>
}

export interface PageModel {
  id: string
  file: File
  width: number
  height: number
  /** 检测层的框，一次写入只读。 */
  detect: Frame[]
  /** 按游戏布局修正 之后的整份框集；没执行过就是 null。 */
  layout: Frame[] | null
  edits: Edits
}

export interface Hit {
  /** 库中第几行；换装备 id 要经表头的 indices。 */
  slot: number
  score: number
}
