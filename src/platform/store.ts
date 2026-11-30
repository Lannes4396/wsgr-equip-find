import type { Box, Candidate, CellInfo, Edits, Frame, FrameId } from '@/core/types'

const DB_NAME = 'wsgrequip'
const STORE = 'pages'
/** 记录结构从 EditBox 换成 detect/layout/edits 三层，旧记录读出来会被 isStoredPage 挡掉。 */
const VERSION = 2

export interface StoredPage {
  id: string
  name: string
  type: string
  blob: Blob
  width: number
  height: number
  detect: Frame[]
  layout: Frame[] | null
  edits: Edits
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(null)
  })
}

export async function loadPages(): Promise<StoredPage[]> {
  const db = await openDb()
  if (!db) return []
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    req.onsuccess = () => {
      const rows = (req.result as unknown[]) ?? []
      resolve(rows.filter(isStoredPage).map(withFixedCells))
    }
    req.onerror = () => resolve([])
  })
}

function isBox(v: unknown): v is Box {
  if (!v || typeof v !== 'object') return false
  const b = v as Partial<Box>
  return (
    typeof b.x0 === 'number' &&
    typeof b.y0 === 'number' &&
    typeof b.x1 === 'number' &&
    typeof b.y1 === 'number' &&
    typeof b.score === 'number' &&
    typeof b.cls === 'number'
  )
}

function isFrame(v: unknown): v is Frame {
  if (!v || typeof v !== 'object') return false
  const f = v as Partial<Frame>
  return typeof f.id === 'string' && isBox(f.box)
}

/** 早先这个字段叫 top5，只存五条；读到旧记录时补成 cands。 */
type LegacyCell = CellInfo & { top5?: Candidate[] }

function isCell(v: unknown): v is LegacyCell {
  if (!v || typeof v !== 'object') return false
  const c = v as Partial<LegacyCell>
  return (
    typeof c.index === 'number' &&
    typeof c.name === 'string' &&
    (Array.isArray(c.cands) || Array.isArray(c.top5))
  )
}

function fixCell(c: LegacyCell): CellInfo {
  return Array.isArray(c.cands) ? c : { ...c, cands: c.top5 ?? [] }
}

/** 旧记录的 top5 补成 cands，其余原样带过。 */
function withFixedCells(row: StoredPage): StoredPage {
  const cells: Record<FrameId, CellInfo> = {}
  for (const [id, cell] of Object.entries(row.edits.cells)) cells[id] = fixCell(cell)
  return { ...row, edits: { ...row.edits, cells } }
}

function isEdits(v: unknown): v is Edits {
  if (!v || typeof v !== 'object') return false
  const e = v as Partial<Edits>
  if (!Array.isArray(e.removed) || !e.removed.every((id) => typeof id === 'string')) return false
  if (!Array.isArray(e.added) || !e.added.every(isFrame)) return false
  if (!e.placed || typeof e.placed !== 'object') return false
  if (!e.cells || typeof e.cells !== 'object') return false
  return (
    Object.values(e.placed).every(isBox) &&
    Object.values(e.cells).every(isCell)
  )
}

/** 旧版本或写了一半的记录不能被当成页面用。 */
export function isStoredPage(v: unknown): v is StoredPage {
  if (!v || typeof v !== 'object') return false
  const p = v as Partial<StoredPage>
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.type === 'string' &&
    p.blob instanceof Blob &&
    typeof p.width === 'number' &&
    p.width > 0 &&
    typeof p.height === 'number' &&
    p.height > 0 &&
    Array.isArray(p.detect) &&
    p.detect.every(isFrame) &&
    (p.layout === null || (Array.isArray(p.layout) && p.layout.every(isFrame))) &&
    isEdits(p.edits)
  )
}

export async function savePages(pages: StoredPage[]): Promise<boolean> {
  const db = await openDb()
  if (!db) return false
  return new Promise<boolean>((resolve) => {
    let failed = false
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    try {
      store.clear()
      for (const page of pages) store.put(page)
    } catch {
      failed = true
    }
    tx.oncomplete = () => resolve(!failed)
    tx.onerror = () => resolve(false)
    tx.onabort = () => resolve(false)
  })
}

export async function clearPages(): Promise<void> {
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}

/** 申请持久化存储；浏览器按站点活跃度自行决定，被拒也不影响已有数据。 */
export async function requestPersistent(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
  try {
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
