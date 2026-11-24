#!/usr/bin/env node
// 上传 public/assets 下的资产到 R2，并最后覆盖 manifest。
import { AwsClient } from 'aws4fetch'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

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
}

async function put(key, body, { contentType, cacheControl }) {
  const res = await client.fetch(endpoint(key), {
    method: 'PUT',
    body,
    headers: { 'Content-Type': contentType, 'Cache-Control': cacheControl },
  })
  if (!res.ok) throw new Error(`PUT ${key} -> HTTP ${res.status}: ${await res.text()}`)
  console.log(`up ${key}  ${(body.byteLength / 2 ** 20).toFixed(2)}MB`)
}

for (const entry of Object.values(manifest.files)) {
  const ext = entry.file.slice(entry.file.lastIndexOf('.'))
  await put(entry.file, await readFile(join(outDir, entry.file)), {
    contentType: CONTENT_TYPES[ext] || 'application/octet-stream',
    cacheControl: 'public, max-age=31536000, immutable',
  })
}

await put('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`), {
  contentType: CONTENT_TYPES['.json'],
  cacheControl: 'no-cache',
})

console.log(`完成，manifest 版本 ${manifest.version}，共 ${Object.keys(manifest.files).length} 个文件`)
