export interface EquipRecord {
  index: number
  name: string
  rarity: number
  type: number
}

/** embedded.bin 的表头：4 字节 magic + 4 字节表头长度 + JSON 表头 + 定长浮点数据。 */
export interface BinHeader {
  rows: number
  dim: number
  dtype?: string
  layout?: string
  byteorder?: string
  /** 按行顺序排的装备 id。 */
  indices?: number[]
  ckpt_sha?: string
  onnx_sha256?: string
}

export interface Bank {
  header: BinHeader
  rows: number
  dim: number
  indices: number[]
  /** 一律展开成 float32，点积直接在上面算。 */
  bank: Float32Array
}

export interface Library extends Bank {
  /** 与矩阵行对齐：第 n 条是第 n 行那件装备。 */
  records: EquipRecord[]
}

const BIN_MAGIC = 0x31425145

/**
 * 检索库里跟着装备一起放的两行非装备类：它们没有装备原图，靠训练时用的整格贴图认。
 * 分类输出落在哪一行就说明这一格是什么，index > 0 才是装备。
 */
export const SPECIAL_SLOTS: Record<number, string> = {
  [-1]: '没有装备',
  [-2]: '无法装备',
}

const ITEM_BYTES: Record<string, number> = { float16: 2, float32: 4 }

const decoder = new TextDecoder()

/** IEEE 754 半精度转单精度。 */
function halfToFloat(h: number): number {
  const sign = h & 0x8000 ? -1 : 1
  const exponent = (h >> 10) & 0x1f
  const fraction = h & 0x3ff
  if (exponent === 0) return sign * fraction * 2 ** -24
  if (exponent === 31) return fraction ? Number.NaN : sign * Number.POSITIVE_INFINITY
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15)
}

function readIndices(raw: number[] | undefined, rows: number): number[] {
  if (!Array.isArray(raw)) throw new Error('embedded.bin 的表头里没有 indices，认不出每行对应哪件装备')
  if (raw.length !== rows) throw new Error(`embedded.bin 有 ${rows} 行，indices 只有 ${raw.length} 个`)
  const seen = new Set<number>()
  for (const index of raw) {
    if (!Number.isInteger(index) || index === 0) throw new Error(`embedded.bin 的 indices 里有非法 id：${index}`)
    if (index < 0 && !(index in SPECIAL_SLOTS)) throw new Error(`embedded.bin 的 indices 里有未知的非装备类：${index}`)
    if (seen.has(index)) throw new Error(`embedded.bin 的 indices 重复：${index}`)
    seen.add(index)
  }
  return [...raw]
}

/** 读表头与数据段；float16 在这里展开成 float32，float32 直接铺在原 buffer 上。 */
export function parseBank(bin: ArrayBuffer): Bank {
  if (bin.byteLength < 8) throw new Error('embedded.bin 太短，读不到表头')
  const view = new DataView(bin)
  const magic = view.getUint32(0, true)
  const headerLength = view.getUint32(4, true)
  if (magic !== BIN_MAGIC) throw new Error('embedded.bin 的表头标识不对，可能还是旧版文件')
  if (8 + headerLength > bin.byteLength) throw new Error('embedded.bin 的表头长度超出文件大小')

  let header: BinHeader
  try {
    header = JSON.parse(decoder.decode(bin.slice(8, 8 + headerLength))) as BinHeader
  } catch {
    throw new Error('embedded.bin 的表头不是合法 JSON')
  }
  const itemBytes = ITEM_BYTES[header.dtype ?? '']
  if (!itemBytes) throw new Error(`embedded.bin 的类型是 ${header.dtype}，只支持 float16 或 float32`)
  if (header.layout !== 'row-major') throw new Error(`embedded.bin 按 ${header.layout} 存放，只支持 row-major`)
  if (header.byteorder && header.byteorder !== 'little') {
    throw new Error(`embedded.bin 的字节序是 ${header.byteorder}，只支持 little`)
  }
  const { rows, dim } = header
  if (!Number.isInteger(rows) || rows <= 0) throw new Error('embedded.bin 的表头里没有行数')
  if (!Number.isInteger(dim) || dim <= 0) throw new Error('embedded.bin 的表头里没有维度')
  const indices = readIndices(header.indices, rows)

  const offset = 8 + headerLength
  const span = rows * dim * itemBytes
  if (bin.byteLength - offset !== span) {
    throw new Error(`embedded.bin 的数据 ${bin.byteLength - offset} 字节，与 ${rows}×${dim}×${itemBytes} 不符`)
  }

  let bank: Float32Array
  if (itemBytes === 4) {
    bank = offset % 4 === 0 ? new Float32Array(bin, offset, rows * dim) : new Float32Array(bin.slice(offset))
  } else {
    const data = new DataView(bin, offset, span)
    bank = new Float32Array(rows * dim)
    for (let i = 0; i < bank.length; i += 1) bank[i] = halfToFloat(data.getUint16(i * 2, true))
  }
  return { header, rows, dim, indices, bank }
}

/** 表头里的 indices 把每一行绑到图鉴 id 上，这里按行顺序把它们换成图鉴记录。 */
export function parseLibrary(equipJson: string, bin: ArrayBuffer): Library {
  const equip = JSON.parse(equipJson) as EquipRecord[]
  if (!Array.isArray(equip) || equip.length === 0) throw new Error('equip.json 为空')

  const byIndex = new Map<number, EquipRecord>()
  for (const record of equip) {
    if (!Number.isInteger(record.index) || record.index <= 0) {
      throw new Error(`equip.json 的 id 非法：${record.index}`)
    }
    if (byIndex.has(record.index)) throw new Error(`equip.json 的 id 重复：${record.index}`)
    byIndex.set(record.index, record)
  }

  const parsed = parseBank(bin)
  const records = parsed.indices.map((index) => {
    if (index < 0) return { index, name: SPECIAL_SLOTS[index], rarity: 0, type: 0 }
    const record = byIndex.get(index)
    if (!record) throw new Error(`embedded.bin 里的 id ${index} 不在 equip.json 里`)
    return record
  })
  return { ...parsed, records }
}
