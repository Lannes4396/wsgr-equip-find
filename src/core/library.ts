export interface EquipRecord {
  index: number
  name: string
  rarity: number
  type: number
  row: number
}

export interface Library {
  records: EquipRecord[]
  bank: Float32Array
  rows: number
  dim: number
}

/** equip.json 的行序必须与 embedded.bin 的行一一对应，这里把这种隐式约定显式校验一遍。 */
export function parseLibrary(equipJson: string, bin: ArrayBuffer): Library {
  const records = JSON.parse(equipJson) as EquipRecord[]
  if (!Array.isArray(records) || records.length === 0) throw new Error('equip.json 为空')
  if (bin.byteLength % (records.length * 4) !== 0) {
    throw new Error(`embedded.bin 大小 ${bin.byteLength} 不是 ${records.length} 行的整数倍`)
  }
  const dim = bin.byteLength / (records.length * 4)
  if (dim <= 0) throw new Error('embedded.bin 维度非法')

  const rows = records.length
  const seen = new Uint8Array(rows)
  for (const r of records) {
    if (!Number.isInteger(r.row) || r.row < 0 || r.row >= rows) {
      throw new Error(`equip.json 行号非法：${r.index} -> row ${r.row}`)
    }
    if (seen[r.row]) throw new Error(`equip.json 行号重复：${r.row}`)
    seen[r.row] = 1
  }

  return { records, bank: new Float32Array(bin), rows, dim }
}

export function recordsByRow(lib: Library): EquipRecord[] {
  const out = new Array<EquipRecord>(lib.rows)
  for (const r of lib.records) out[r.row] = r
  return out
}
