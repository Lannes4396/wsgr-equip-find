#!/usr/bin/env node
// 上传 public/assets 下的资产到 R2，并最后覆盖 manifest。
// 文件名里带内容哈希，同名即同内容，所以默认只传桶里还没有的。
// PUBLISH_FORCE=1 全量重传，PUBLISH_CHECK=1 只看会传什么，PUBLISH_NO_COMPRESS=1 关掉预压缩；直接 node 跑时也认 --force / --check。
// 用环境变量是因为 npm run 会把 --force、--dry-run、--check 这类名字当成自己的选项拦下来。
import { AwsClient } from 'aws4fetch'
import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

const ROOT = resolve(import.meta.dirname, '..')
process.loadEnvFile(join(ROOT, '.env'))

const required = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']
const missing = required.filter((k) => !process.env[k])
if (missing.length) {
  console.error(`.env 缺少：${missing.join(', ')}`)
  process.exit(1)
}

const cfg = JSON.parse(await readFile(join(ROOT, 'assets.config.json'), 'utf8'))
const outDir = resolve(ROOT, cfg.output)
const manifest = JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'))

const flags = process.argv.slice(2)
const force = flags.includes('--force') || process.env.PUBLISH_FORCE === '1'
const dryRun = flags.includes('--check') || process.env.PUBLISH_CHECK === '1'

const client = new AwsClient({
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  service: 's3',
  region: 'auto',
})

const endpoint = (key) =>
  `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${process.env.R2_BUCKET}/${key}`

const CONTENT_TYPES = {
  '.onnx': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

const stats = { up: 0, skip: 0, raw: 0, sent: 0, verified: 0 }

/** wasm 与 onnx 是纯二进制，压了能小一大截；webp/json 本来就是压缩过的，再压没意义。 */
const COMPRESS_EXT = new Set(['.wasm', '.onnx', '.bin'])
const compress = process.env.PUBLISH_NO_COMPRESS !== '1'
const extOf = (key) => key.slice(key.lastIndexOf('.'))

async function head(key) {
  const res = await client.fetch(endpoint(key), { method: 'HEAD' })
  if (res.status === 404) return { exists: false, encoding: '' }
  if (!res.ok) throw new Error(`HEAD ${key} -> HTTP ${res.status}`)
  return { exists: true, encoding: res.headers.get('content-encoding') ?? '' }
}

function encode(key, buf) {
  if (!compress || !COMPRESS_EXT.has(extOf(key))) return { body: buf, headers: {} }
  const body = brotliCompressSync(buf, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: buf.length },
  })
  return { body, headers: { 'Content-Encoding': 'br', Vary: 'Accept-Encoding' } }
}

async function put(key, body, { contentType, cacheControl, headers = {} }) {
  if (dryRun) {
    console.log(`would up ${key}  ${(body.byteLength / 2 ** 20).toFixed(2)}MB`)
    stats.up += 1
    stats.sent += body.byteLength
    return
  }
  const res = await client.fetch(endpoint(key), {
    method: 'PUT',
    body,
    headers: { 'Content-Type': contentType, 'Cache-Control': cacheControl, ...headers },
  })
  if (!res.ok) throw new Error(`PUT ${key} -> HTTP ${res.status}: ${await res.text()}`)
  stats.up += 1
  stats.sent += body.byteLength
  console.log(`up ${key}  ${(body.byteLength / 2 ** 20).toFixed(2)}MB`)
}

/**
 * 桶里已有同名文件就跳过：名字里是内容哈希，同名必然同内容。
 * 除了「在不在」，还要看编码：以前传的是未压缩版本时得补传一次。
 */
async function sync(key, load, options) {
  const wantBr = compress && COMPRESS_EXT.has(extOf(key))
  if (!force) {
    const { exists, encoding } = await head(key)
    if (exists && (!wantBr || encoding === 'br')) {
      stats.skip += 1
      return
    }
  }
  const raw = await load()
  const { body, headers } = encode(key, raw)
  stats.raw += raw.byteLength
  if (body !== raw) {
    console.log(`${key}  ${(raw.byteLength / 2 ** 20).toFixed(2)}MB -> ${(body.byteLength / 2 ** 20).toFixed(2)}MB（−${(100 - (body.byteLength / raw.byteLength) * 100).toFixed(0)}%）`)
  }
  await put(key, body, { ...options, headers })
}

for (const entry of Object.values(manifest.files)) {
  const ext = entry.file.slice(entry.file.lastIndexOf('.'))
  await sync(entry.file, () => readFile(join(outDir, entry.file)), {
    contentType: CONTENT_TYPES[ext] || 'application/octet-stream',
    cacheControl: 'public, max-age=31536000, immutable',
  })
}

if (manifest.icons) {
  const dir = manifest.icons.dir
  const iconType = CONTENT_TYPES[`.${manifest.icons.ext ?? 'png'}`] || 'application/octet-stream'
  const names = await readdir(join(outDir, dir))
  let done = 0
  const batch = 24
  for (let i = 0; i < names.length; i += batch) {
    await Promise.all(
      names.slice(i, i + batch).map((name) =>
        sync(`${dir}/${name}`, () => readFile(join(outDir, dir, name)), {
          contentType: iconType,
          cacheControl: 'public, max-age=31536000, immutable',
        }),
      ),
    )
    done += Math.min(batch, names.length - i)
    if (done % 200 === 0 || done === names.length) console.log(`icons ${done}/${names.length}`)
  }
}

// manifest 指向的文件都确认在桶里之后才覆盖它，中途失败不会让线上读到半套资源。
const referenced = [
  ...Object.values(manifest.files).map((entry) => entry.file),
  ...(manifest.icons ? (await readdir(join(outDir, manifest.icons.dir))).map((name) => `${manifest.icons.dir}/${name}`) : []),
]
const absent = []
for (let i = 0; i < referenced.length; i += 24) {
  const chunk = referenced.slice(i, i + 24)
  const found = await Promise.all(chunk.map((key) => head(key)))
  chunk.forEach((key, at) => {
    if (!found[at]) absent.push(key)
  })
  stats.verified += chunk.length
}
if (absent.length) throw new Error(`这些文件还不在桶里，先别覆盖 manifest：${absent.slice(0, 5).join(', ')}${absent.length > 5 ? ' …' : ''}`)

if (dryRun) {
  console.log(
    `dry-run：将上传 ${stats.up} 个文件（发送 ${(stats.sent / 2 ** 20).toFixed(1)}MB，原始 ${(stats.raw / 2 ** 20).toFixed(1)}MB），跳过 ${stats.skip} 个；manifest 未改动`,
  )
} else {
  await put('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`), {
    contentType: CONTENT_TYPES['.json'],
    cacheControl: 'no-cache',
  })
  console.log(
    `完成，manifest 版本 ${manifest.version}：上传 ${stats.up} 个（发送 ${(stats.sent / 2 ** 20).toFixed(1)}MB，原始 ${(stats.raw / 2 ** 20).toFixed(1)}MB），跳过 ${stats.skip} 个，桶内已确认 ${stats.verified} 个`,
  )
}
