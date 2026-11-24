#!/usr/bin/env node
// 把模型产物与图标同步到 public/assets，并写带 sha256 的 manifest。
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const cfg = JSON.parse(await readFile(join(ROOT, 'assets.config.json'), 'utf8'))
const outDir = resolve(ROOT, cfg.output)

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

const files = {}
const sources = Object.entries(cfg.modelFiles).map(([name, src]) => [name, resolve(cfg.models, src)])
sources.push(['ort', resolve(ROOT, cfg.ortWasm)])

for (const [name, srcPath] of sources) {
  const buf = await readFile(srcPath)
  const sha = sha256(buf)
  const file = `${name}.${sha.slice(0, 8)}${extname(srcPath)}`
  await mkdir(outDir, { recursive: true })
  await writeFile(join(outDir, file), buf)
  files[name] = { file, sha256: sha, bytes: buf.byteLength }
  console.log(`${basename(srcPath)} -> ${file}  ${(buf.byteLength / 2 ** 20).toFixed(2)}MB`)
}

const version = createHash('sha256')
  .update(Object.entries(files).map(([k, v]) => `${k}:${v.sha256}`).join('|'))
  .digest('hex')
  .slice(0, 12)

const detectMeta = JSON.parse(await readFile(resolve(cfg.models, 'detect.json'), 'utf8'))
const manifest = {
  version,
  files,
  detect: { classes: detectMeta.num_classes, names: detectMeta.names },
}
await writeFile(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`manifest ${version} -> ${join(cfg.output, 'manifest.json')}`)

const iconDir = resolve(ROOT, cfg.icons)
const iconOut = join(outDir, 'icons')
await mkdir(iconOut, { recursive: true })
const { readdir } = await import('node:fs/promises')
const icons = (await readdir(iconDir)).filter((f) => f.startsWith(cfg.iconPrefix) && f.endsWith('.png'))
for (const f of icons) await copyFile(join(iconDir, f), join(iconOut, f))
console.log(`icons ${icons.length} 张 -> ${join(cfg.output, 'icons')}`)
