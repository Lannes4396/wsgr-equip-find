import type { Batch, EditBox } from '@/core/types'

const DB_NAME = 'wsgrequip'
const STORE = 'pages'
const VERSION = 1

export interface StoredPage {
  id: string
  name: string
  type: string
  blob: Blob
  width: number
  height: number
  boxes: EditBox[]
  batches: Batch[]
  phase?: 'detect' | 'classify'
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
      resolve(rows.filter(isStoredPage))
    }
    req.onerror = () => resolve([])
  })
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
    Array.isArray(p.boxes) &&
    Array.isArray(p.batches) &&
    p.boxes.every((b) => !!b && typeof b === 'object' && !!b.box && typeof b.id === 'number')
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
