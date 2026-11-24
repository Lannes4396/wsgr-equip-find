import { zipSync } from 'fflate'

export interface GtCell {
  crop: string
  page: string
  index: number
  row: number
  name: string
}

export interface EquipTableMeta {
  path: string
  sha: string
  classes: number
}

function isoNow(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function buildCellsGt(cells: GtCell[], equip: EquipTableMeta): string {
  return JSON.stringify(
    {
      version: 1,
      created: isoNow(),
      note: '网页导出；index 为图鉴 id，row 为检索库行号',
      equip_table: { path: equip.path, sha: equip.sha, classes: equip.classes },
      records: cells,
    },
    null,
    1,
  )
}

export async function packZip(files: Record<string, Uint8Array>): Promise<Blob> {
  const zipped = zipSync(files, { level: 0 })
  return new Blob([zipped], { type: 'application/zip' })
}
