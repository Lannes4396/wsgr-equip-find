import { validateManifest } from '../core/manifest'
import type { AssetName, Manifest } from '../core/types'

const CACHE_NAME = 'wsgrequip-assets-v1'
const VIRTUAL_ROOT = 'https://wsgrequip.invalid/'
const MANIFEST_KEY = new URL('__manifest__', VIRTUAL_ROOT).href

/** Cache Storage 里用得到的部分；测试可传假实现。 */
export interface CacheLike {
  match(key: string): Promise<Response | undefined>
  put(key: string, res: Response): Promise<void>
}

export interface AssetOptions {
  cache?: CacheLike | null
  fetch?: (input: string) => Promise<Response>
  retries?: number
}

async function openCache(): Promise<CacheLike | null> {
  const storage = (globalThis as { caches?: { open(name: string): Promise<CacheLike> } }).caches
  if (!storage) return null
  try {
    return await storage.open(CACHE_NAME)
  } catch {
    return null
  }
}

async function resolveCache(options: AssetOptions): Promise<CacheLike | null> {
  return options.cache === undefined ? openCache() : options.cache
}

export function sha256Hex(buf: ArrayBuffer): Promise<string> {
  return crypto.subtle.digest('SHA-256', buf).then((d) =>
    Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join(''),
  )
}

function assetKey(name: AssetName, sha: string): string {
  return new URL(`${name}/${sha}`, VIRTUAL_ROOT).href
}

async function readBody(res: Response, total: number, onProgress?: (loaded: number) => void) {
  if (!res.body || !onProgress) return res.arrayBuffer()
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.byteLength
    onProgress(Math.min(loaded, total))
  }
  const out = new Uint8Array(loaded)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.byteLength
  }
  return out.buffer
}

export async function fetchManifest(url: string, options: AssetOptions = {}): Promise<Manifest> {
  const cache = await resolveCache(options)
  const doFetch = options.fetch ?? fetch
  const retries = options.retries ?? 3
  let last: unknown
  for (let i = 0; i < retries; i += 1) {
    try {
      const res = await doFetch(`${url}?t=${Date.now()}`)
      if (!res.ok) throw new Error(`manifest HTTP ${res.status}`)
      const manifest = (await res.json()) as Manifest
      validateManifest(manifest)
      await cache?.put(MANIFEST_KEY, new Response(JSON.stringify(manifest)))
      return manifest
    } catch (e) {
      last = e
    }
  }
  const hit = await cache?.match(MANIFEST_KEY)
  if (hit) return (await hit.json()) as Manifest
  throw new Error(`拉取 manifest 失败：${last instanceof Error ? last.message : String(last)}`)
}

export async function ensureAsset(
  manifest: Manifest,
  manifestUrl: string,
  name: AssetName,
  onProgress?: (loaded: number) => void,
  options: AssetOptions = {},
): Promise<ArrayBuffer> {
  const entry = manifest.files[name]
  const cache = await resolveCache(options)
  const doFetch = options.fetch ?? fetch
  const key = assetKey(name, entry.sha256)

  const hit = await cache?.match(key)
  if (hit) return hit.arrayBuffer()

  const base = manifest.base || new URL('.', manifestUrl).href
  const res = await doFetch(base + entry.file)
  if (!res.ok) throw new Error(`${name} 下载失败：HTTP ${res.status}（${base + entry.file}）`)

  const buf = await readBody(res, entry.bytes, onProgress)
  const got = await sha256Hex(buf)
  if (got !== entry.sha256) {
    throw new Error(`${name} 校验失败：期望 ${entry.sha256.slice(0, 12)}，实际 ${got.slice(0, 12)}`)
  }
  await cache?.put(key, new Response(buf.slice(0)))
  return buf
}
