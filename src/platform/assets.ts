import { validateManifest } from '../core/manifest'
import { REQUIRED_ASSETS } from '../core/manifest'
import type { AssetName, Manifest } from '../core/types'

const CACHE_NAME = 'wsgrequip-assets-v1'
const VIRTUAL_ROOT = 'https://wsgrequip.invalid/'
const MANIFEST_KEY = new URL('__manifest__', VIRTUAL_ROOT).href
const MISSING_MANIFEST = '没找到 manifest.json：开发时先跑 npm run sync，线上检查 VITE_MANIFEST_URL'

/** Cache Storage 里用得到的部分；测试可传假实现。 */
export interface CacheLike {
  match(key: string): Promise<Response | undefined>
  put(key: string, res: Response): Promise<void>
  keys?(): Promise<readonly (string | { url: string })[]>
  delete?(key: string): Promise<boolean>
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
      if (res.status === 404) throw new Error(MISSING_MANIFEST)
      if (!res.ok) throw new Error(`资源地址不可用（HTTP ${res.status}）`)
      let manifest: Manifest
      try {
        manifest = JSON.parse(await res.text()) as Manifest
      } catch {
        throw new Error(MISSING_MANIFEST)
      }
      validateManifest(manifest)
      await cache?.put(MANIFEST_KEY, new Response(JSON.stringify(manifest)))
      return manifest
    } catch (e) {
      last = e
      // 清单不存在是配置问题，重试与读旧缓存都救不了，直接报出来。
      if (e instanceof Error && e.message === MISSING_MANIFEST) throw e
    }
  }
  const hit = await cache?.match(MANIFEST_KEY)
  if (hit) return (await hit.json()) as Manifest
  if (last instanceof Error && last.message.startsWith('资源地址')) throw last
  throw new Error('连不上资源站，检查网络后重试')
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

  const page = typeof document === 'undefined' ? 'http://localhost/' : document.baseURI
  const base = manifest.base || new URL('.', new URL(manifestUrl, page)).href
  const res = await doFetch(base + entry.file)
  if (!res.ok) throw new Error(`下载没完成（HTTP ${res.status}），点重试再来一次`)

  const buf = await readBody(res, entry.bytes, onProgress)
  const got = await sha256Hex(buf)
  if (got !== entry.sha256) {
    throw new Error('下载的文件不完整，点重试再来一次')
  }
  await cache?.put(key, new Response(buf.slice(0)))
  return buf
}

/** 清掉上一版模型留在缓存里的资产，避免每次版本更新多占一份体积。 */
export async function pruneCache(manifest: Manifest, options: AssetOptions = {}): Promise<number> {
  const cache = await resolveCache(options)
  if (!cache?.keys || !cache.delete) return 0
  const keep = new Set<string>([MANIFEST_KEY])
  for (const name of REQUIRED_ASSETS) keep.add(assetKey(name, manifest.files[name].sha256))
  let removed = 0
  for (const entry of await cache.keys()) {
    const url = typeof entry === 'string' ? entry : entry.url
    if (!url.startsWith(VIRTUAL_ROOT) || keep.has(url)) continue
    if (await cache.delete(url)) removed += 1
  }
  return removed
}
