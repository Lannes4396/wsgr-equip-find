import { describe, expect, it, vi } from 'vitest'
import { REQUIRED_ASSETS, validateManifest } from '../src/core/manifest'
import type { Manifest } from '../src/core/types'
import { ensureAsset, fetchManifest, pruneCache, sha256Hex, type CacheLike } from '../src/platform/assets'

const BODY = new TextEncoder().encode('asset-body').buffer
const MANIFEST_URL = 'http://wsgre.test/assets/manifest.json'

const entryOf = async () => ({ file: 'detect.abc.onnx', sha256: await sha256Hex(BODY), bytes: BODY.byteLength })

async function makeManifest(): Promise<Manifest> {
  const entry = await entryOf()
  return {
    version: 'test',
    files: { detect: entry, classify: entry, library: entry, equip: entry, ort: entry },
  }
}

function fakeCache(): CacheLike & { store: Map<string, Response> } {
  const store = new Map<string, Response>()
  return {
    store,
    async match(key) {
      return store.get(key)
    },
    async put(key, res) {
      store.set(key, res)
    },
    async keys() {
      return [...store.keys()]
    },
    async delete(key) {
      return store.delete(key)
    },
  }
}

/** 按 URL 返回内容；manifest.json 走 JSON，其余返回资产字节。 */
function stubFetch(manifest: Manifest, { tamper = false, status = 200 } = {}) {
  const calls: string[] = []
  const fn = vi.fn(async (input: string) => {
    calls.push(input)
    if (input.includes('manifest.json')) return new Response(JSON.stringify(manifest), { status: 200 })
    if (status !== 200) return new Response('', { status })
    return new Response(tamper ? new TextEncoder().encode('other') : BODY, { status: 200 })
  })
  return { fn, calls }
}

describe('validateManifest', () => {
  it('接受合法 manifest', async () => {
    const files = await fixt()
    expect(() => validateManifest({ version: 'v', files })).not.toThrow()
  })

  it('缺 version 时拒绝', () => {
    expect(() => validateManifest({} as Manifest)).toThrow(/缺 version/)
  })

  it('缺资产时拒绝', async () => {
    const files = await fixt()
    delete (files as Partial<Manifest['files']>).library
    expect(() => validateManifest({ version: 'v', files })).toThrow(/缺资产：library/)
  })

  it('sha256 非 64 位小写十六进制时拒绝', async () => {
    const files = await fixt()
    files.detect.sha256 = 'XYZ'
    expect(() => validateManifest({ version: 'v', files })).toThrow(/sha256/)
  })

  it('bytes 非正数时拒绝', async () => {
    const files = await fixt()
    files.equip.bytes = 0
    expect(() => validateManifest({ version: 'v', files })).toThrow(/bytes/)
  })

  it('file 为空时拒绝', async () => {
    const files = await fixt()
    files.ort.file = ''
    expect(() => validateManifest({ version: 'v', files })).toThrow(/file/)
  })
})

describe('fetchManifest', () => {
  it('拉取并校验后写入缓存', async () => {
    const cache = fakeCache()
    const { fn } = stubFetch(await makeManifest())
    const m = await fetchManifest(MANIFEST_URL, { cache, fetch: fn })
    expect(m.version).toBe('test')
    expect(cache.store.size).toBe(1)
  })

  it('失败后重试，成功即返回', async () => {
    const cache = fakeCache()
    const manifest = await makeManifest()
    let n = 0
    const fn = vi.fn(async (_input: string) => {
      n += 1
      if (n < 3) throw new Error('network')
      return new Response(JSON.stringify(manifest), { status: 200 })
    })
    await expect(fetchManifest(MANIFEST_URL, { cache, fetch: fn, retries: 3 })).resolves.toMatchObject({
      version: 'test',
    })
    expect(n).toBe(3)
  })

  it('全部失败时回落到缓存里的旧 manifest', async () => {
    const cache = fakeCache()
    await fetchManifest(MANIFEST_URL, { cache, fetch: stubFetch(await makeManifest()).fn })
    const fail = vi.fn(async () => {
      throw new Error('offline')
    })
    const m = await fetchManifest(MANIFEST_URL, { cache, fetch: fail, retries: 2 })
    expect(m.version).toBe('test')
  })

  it('无缓存且全部失败时报错', async () => {
    const fail = vi.fn(async () => {
      throw new Error('offline')
    })
    await expect(fetchManifest(MANIFEST_URL, { cache: null, fetch: fail, retries: 2 })).rejects.toThrow(
      /连不上资源站/,
    )
  })

  it('清单不存在时一次就报错，不重试也不读旧缓存', async () => {
    const cache = fakeCache()
    await fetchManifest(MANIFEST_URL, { cache, fetch: stubFetch(await makeManifest()).fn })
    const missing = vi.fn(async () => new Response('', { status: 404 }))
    await expect(fetchManifest(MANIFEST_URL, { cache, fetch: missing, retries: 3 })).rejects.toThrow(
      /先跑 npm run sync/,
    )
    expect(missing).toHaveBeenCalledTimes(1)
  })
})

describe('ensureAsset', () => {
  it('下载内容与 manifest 一致时返回并写回', async () => {
    const cache = fakeCache()
    const manifest = await makeManifest()
    const { fn } = stubFetch(manifest)
    const buf = await ensureAsset(manifest, MANIFEST_URL, 'detect', undefined, { cache, fetch: fn })
    expect(buf.byteLength).toBe(BODY.byteLength)
    expect(cache.store.size).toBe(1)
  })

  it('缓存命中时不再发请求', async () => {
    const cache = fakeCache()
    const manifest = await makeManifest()
    const { fn, calls } = stubFetch(manifest)
    await ensureAsset(manifest, MANIFEST_URL, 'detect', undefined, { cache, fetch: fn })
    const before = calls.length
    const again = await ensureAsset(manifest, MANIFEST_URL, 'detect', undefined, { cache, fetch: fn })
    expect(calls.length).toBe(before)
    expect(again.byteLength).toBe(BODY.byteLength)
  })

  it('内容被篡改时中止、报出期望值且不写缓存', async () => {
    const cache = fakeCache()
    const manifest = await makeManifest()
    manifest.files.detect.sha256 = '0'.repeat(64)
    const { fn } = stubFetch(manifest, { tamper: true })
    await expect(
      ensureAsset(manifest, MANIFEST_URL, 'detect', undefined, { cache, fetch: fn }),
    ).rejects.toThrow(/下载的文件不完整/)
    expect(cache.store.size).toBe(0)
  })

  it('下载失败时报出 HTTP 状态', async () => {
    const manifest = await makeManifest()
    const { fn } = stubFetch(manifest, { status: 404 })
    await expect(
      ensureAsset(manifest, MANIFEST_URL, 'detect', undefined, { cache: null, fetch: fn }),
    ).rejects.toThrow(/HTTP 404/)
  })

  it('上报下载进度', async () => {
    const manifest = await makeManifest()
    const seen: number[] = []
    const { fn } = stubFetch(manifest)
    await ensureAsset(manifest, MANIFEST_URL, 'detect', (n) => seen.push(n), { cache: null, fetch: fn })
    expect(seen.at(-1)).toBe(BODY.byteLength)
  })

  it('manifest 地址是相对路径时按页面地址解析', async () => {
    const manifest = await makeManifest()
    const { fn, calls } = stubFetch(manifest)
    const scope = globalThis as { document?: { baseURI: string } }
    const saved = Object.getOwnPropertyDescriptor(scope, 'document')
    Object.defineProperty(scope, 'document', {
      value: { baseURI: 'http://wsgre.test/app/index.html' },
      configurable: true,
    })
    try {
      await ensureAsset(manifest, '/app/assets/manifest.json', 'detect', undefined, {
        cache: null,
        fetch: fn,
      })
    } finally {
      if (saved) Object.defineProperty(scope, 'document', saved)
      else Reflect.deleteProperty(scope, 'document')
    }
    expect(calls[0]).toBe(`http://wsgre.test/app/assets/${manifest.files.detect.file}`)
  })
})

describe('pruneCache', () => {
  it('清掉上一版资产，留下当前版本、manifest 与别人的缓存', async () => {
    const cache = fakeCache()
    const manifest = await makeManifest()
    const manifestKey = 'https://wsgrequip.invalid/__manifest__'
    const current = `https://wsgrequip.invalid/detect/${manifest.files.detect.sha256}`
    const stale = `https://wsgrequip.invalid/detect/${'0'.repeat(64)}`
    const other = 'https://example.com/other'
    for (const key of [manifestKey, current, stale, other]) cache.store.set(key, new Response(''))
    const removed = await pruneCache(manifest, { cache })
    expect(removed).toBe(1)
    expect([...cache.store.keys()].sort()).toEqual([manifestKey, current, other].sort())
  })

  it('缓存实现不支持枚举时安静跳过', async () => {
    const manifest = await makeManifest()
    const cache: CacheLike = { match: async () => undefined, put: async () => undefined }
    await expect(pruneCache(manifest, { cache })).resolves.toBe(0)
  })
})

describe('REQUIRED_ASSETS', () => {
  it('覆盖 manifest 全部必需项', () => {
    expect(REQUIRED_ASSETS).toEqual(['detect', 'classify', 'library', 'equip', 'ort'])
  })
})

async function fixt() {
  const entry = await entryOf()
  return { detect: entry, classify: entry, library: entry, equip: entry, ort: entry } as Manifest['files']
}
