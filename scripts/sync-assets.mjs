#!/usr/bin/env node
// 把模型产物同步到 public/assets，把图标烤到星级底图上、编码成 WebP，并写带 sha256 的 manifest。
// 顺手校验产物之间的一致性：detect.onnx 的类别数与输出通道、embedded.bin 的表头与 classify.onnx。
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import sharp from 'sharp'
import { parseNames, readOnnxMeta } from './onnx-meta.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const cfg = JSON.parse(await readFile(join(ROOT, 'assets.config.json'), 'utf8'))
const outDir = resolve(ROOT, cfg.output)
const modelsDir = resolve(ROOT, cfg.models)
const iconDir = resolve(ROOT, cfg.icons)
const textureDir = resolve(ROOT, cfg.textures)

for (const [label, dir] of [
  ['训练产物目录', modelsDir],
  ['图标目录', iconDir],
  ['星级底图目录', textureDir],
]) {
  try {
    await stat(dir)
  } catch {
    console.error(`找不到${label} ${dir}：改 assets.config.json 里对应的路径。`)
    process.exit(1)
  }
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function fail(message) {
  console.error(`产物校验失败：${message}`)
  process.exit(1)
}

const readModel = (key) => readFile(resolve(modelsDir, cfg.modelFiles[key]))

const detectOnnx = await readModel('detect')
const classifyOnnx = await readModel('classify')
const libraryBin = await readModel('library')
const equipJson = await readFile(resolve(ROOT, cfg.equip))

const detectMeta = readOnnxMeta(detectOnnx)
const classifyMeta = readOnnxMeta(classifyOnnx)

const names = parseNames(detectMeta.metadata.names)
const classes = Object.keys(names).length
if (classes === 0) fail('detect.onnx 的 metadata 里没有 names，无法确定类别')
for (let c = 0; c < classes; c += 1) if (!names[c]) fail(`detect.onnx 的类别名不连续：缺 ${c}`)

const detectOut = detectMeta.outputs[0]?.dims ?? []
if (detectOut.length === 3 && typeof detectOut[1] === 'number' && detectOut[1] !== classes + 4) {
  fail(`detect.onnx 输出通道 ${detectOut[1]} 与 ${classes} 个类别（4+${classes}）不符`)
}

/** embedded.bin：4 字节 magic + 4 字节表头长度 + JSON 表头 + float32 数据。 */
const BIN_MAGIC = 0x31425145
function readBinHeader(buf) {
  if (buf.byteLength < 8) fail('embedded.bin 太短，读不到表头')
  const magic = buf.readUInt32LE(0)
  const headerLength = buf.readUInt32LE(4)
  if (magic !== BIN_MAGIC) fail(`embedded.bin 的 magic 是 0x${magic.toString(16)}，不是 EQB1`)
  if (8 + headerLength > buf.byteLength) fail('embedded.bin 的表头长度超出文件大小')
  let header
  try {
    header = JSON.parse(buf.subarray(8, 8 + headerLength).toString('utf8'))
  } catch {
    fail('embedded.bin 的表头不是合法 JSON')
  }
  const offset = 8 + headerLength
  return { header, offset, payload: buf.byteLength - offset }
}

const bin = readBinHeader(libraryBin)
const equipDoc = JSON.parse(equipJson.toString('utf8'))
const records = Array.isArray(equipDoc?.items) ? equipDoc.items : null
if (!records) fail('equip.json 里没有装备清单')
if (!equipDoc.meta || !Array.isArray(equipDoc.meta.sources) || !Array.isArray(equipDoc.meta.statOrder)) {
  fail('equip.json 里没有 meta')
}
const embedDim = Number(classifyMeta.metadata.embed_dim)
const ITEM_BYTES = { float16: 2, float32: 4 }

const itemBytes = ITEM_BYTES[bin.header.dtype]
if (!itemBytes) fail(`embedded.bin 的 dtype 是 ${bin.header.dtype}，只支持 float16 或 float32`)
if (bin.header.layout !== 'row-major') fail(`embedded.bin 的 layout 是 ${bin.header.layout}，只支持 row-major`)
if (bin.header.byteorder && bin.header.byteorder !== 'little') {
  fail(`embedded.bin 的字节序是 ${bin.header.byteorder}，只支持 little`)
}
if (!Number.isInteger(bin.header.rows) || bin.header.rows <= 0) fail('embedded.bin 的表头里没有行数')
if (!Number.isInteger(bin.header.dim) || bin.header.dim <= 0) fail('embedded.bin 的表头里没有维度')
if (bin.payload !== bin.header.rows * bin.header.dim * itemBytes) {
  fail(`embedded.bin 的数据 ${bin.payload} 字节，与 ${bin.header.rows}×${bin.header.dim}×${itemBytes} 不符`)
}

const indices = bin.header.indices
if (!Array.isArray(indices)) fail('embedded.bin 的表头里没有 indices，认不出每行对应哪件装备')
if (indices.length !== bin.header.rows) {
  fail(`embedded.bin 有 ${bin.header.rows} 行，indices 只有 ${indices.length} 个`)
}
const ids = new Map()
for (const record of records) {
  if (!Number.isInteger(record.index) || record.index <= 0) fail(`equip.json 的 id 非法：${record.index}`)
  if (ids.has(record.index)) fail(`equip.json 的 id 重复：${record.index}`)
  ids.set(record.index, record)
}
const embedded = new Set()
for (const id of indices) {
  if (id < 0) {
    if (!cfg.specialSlots?.[id]) fail(`embedded.bin 里有未知的非装备类 ${id}，assets.config.json 的 specialSlots 里没有它`)
  } else if (!ids.has(id)) {
    fail(`embedded.bin 里的 id ${id} 不在 equip.json 里`)
  }
  if (embedded.has(id)) fail(`embedded.bin 的 indices 重复：${id}`)
  embedded.add(id)
}
if (Number.isInteger(embedDim) && bin.header.dim !== embedDim) {
  fail(`embedded.bin 的维度 ${bin.header.dim} 与 classify.onnx 的 embed_dim ${embedDim} 不符`)
}
if (bin.header.onnx_sha256 && bin.header.onnx_sha256 !== sha256(classifyOnnx)) {
  fail('embedded.bin 记录的 onnx_sha256 与 classify.onnx 实际内容不一致，两者不是同一次导出')
}
console.log(
  `校验通过：${classes} 类（${Object.values(names).join(' / ')}）· 嵌入 ${bin.header.rows}×${bin.header.dim} ${bin.header.dtype} · 图鉴 ${records.length} 件`,
)

// 产物目录只留这一次 manifest 引用的文件，上一版的模型与图标目录一并删掉。
await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })

const files = {}
const sources = Object.entries(cfg.modelFiles).map(([name, src]) => [name, resolve(modelsDir, src)])
sources.push(['equip', resolve(ROOT, cfg.equip)])
sources.push(['ort', resolve(ROOT, cfg.ortWasm)])

for (const [name, srcPath] of sources) {
  const raw = await readFile(srcPath)
  // 图鉴源文件按缩进写，便于直接看和 diff；下发的副本压成一行，775 条的缩进要多出 70KB。
  const buf = name === 'equip' ? Buffer.from(JSON.stringify(JSON.parse(raw.toString('utf8')))) : raw
  const sha = sha256(buf)
  const file = `${name}.${sha.slice(0, 8)}${extname(srcPath)}`
  await writeFile(join(outDir, file), buf)
  files[name] = { file, sha256: sha, bytes: buf.byteLength }
  console.log(`${basename(srcPath)} -> ${file}  ${(buf.byteLength / 2 ** 20).toFixed(2)}MB`)
}

// 首页背景：源图近两兆，按 1920 宽缩一遍再转 WebP；只在空首页用到，不进预下载清单。
const backgrounds = {}
for (const [kind, rel] of Object.entries(cfg.backgrounds ?? {})) {
  let buf
  try {
    buf = await sharp(resolve(ROOT, rel)).resize({ width: 1920, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()
  } catch {
    fail(`找不到 ${rel}：首页背景要用它`)
  }
  const sha = sha256(buf)
  const file = `bg-${kind}.${sha.slice(0, 8)}.webp`
  await writeFile(join(outDir, file), buf)
  backgrounds[kind] = { file, sha256: sha, bytes: buf.byteLength }
  console.log(`${basename(rel)} -> ${file}  ${(buf.byteLength / 2 ** 10).toFixed(0)}KB`)
}

// 图标：把装备缩到 iconSize 居中贴到 plateSize 的星级底图上，再编码成 WebP。
const plateCache = new Map()
async function plate(rarity) {
  const cached = plateCache.get(rarity)
  if (cached) return cached
  const path = join(textureDir, `ship_equip_back${rarity}.png`)
  let buf
  try {
    buf = await sharp(path).resize(cfg.plateSize, cfg.plateSize).png().toBuffer()
  } catch {
    return null
  }
  plateCache.set(rarity, buf)
  return buf
}

const inset = Math.round((cfg.plateSize - cfg.iconSize) / 2)
const iconFiles = new Set((await readdir(iconDir)).filter((name) => extname(name) === '.png'))
const drawable = records.filter((record) => iconFiles.has(`${cfg.iconPrefix}${record.index}.png`))
const noArt = records.filter((record) => !iconFiles.has(`${cfg.iconPrefix}${record.index}.png`))
if (noArt.length) {
  console.warn(`图鉴里 ${noArt.length} 件没有原图，跳过图标：${noArt.map((r) => r.index).join(', ')}`)
}
const noVector = records.filter((record) => !embedded.has(record.index))
if (noVector.length) {
  console.warn(`图鉴里 ${noVector.length} 件没有嵌入向量，相近装备里不会出现：${noVector.map((r) => r.index).join(', ')}`)
}
const baked = []
for (const record of drawable) {
  let base
  try {
    base = await plate(record.rarity)
  } catch {
    base = null
  }
  if (!base) {
    console.error(`图鉴第 ${record.index} 件「${record.name}」的稀有度 ${record.rarity} 没有对应底图`)
    process.exit(1)
  }
  const icon = await sharp(join(iconDir, `${cfg.iconPrefix}${record.index}.png`))
    .resize(cfg.iconSize, cfg.iconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  const out = await sharp(base)
    .composite([{ input: icon, left: inset, top: inset }])
    .webp({ quality: 90 })
    .toBuffer()
  baked.push([`${cfg.iconPrefix}${record.index}.webp`, out])
  if (baked.length % 100 === 0) console.log(`图标 ${baked.length}/${drawable.length}`)
}

// 空格与非装备格没有装备原图，整格图案就是训练分类时用的那张贴图，直接缩放过去。
for (const [id, texture] of Object.entries(cfg.specialSlots ?? {})) {
  const index = Number(id)
  if (!embedded.has(index)) continue
  let out
  try {
    out = await sharp(join(textureDir, texture)).resize(cfg.plateSize, cfg.plateSize).webp({ quality: 90 }).toBuffer()
  } catch {
    fail(`找不到 ${join(textureDir, texture)}：非装备类的图标要用它烤`)
  }
  baked.push([`${cfg.iconPrefix}${index}.webp`, out])
}

const iconHash = createHash('sha256')
let iconBytes = 0
for (const [name, buf] of baked) {
  iconBytes += buf.byteLength
  iconHash.update(name).update(buf)
}
const iconsDir = `icons-${iconHash.digest('hex').slice(0, 8)}`
const iconOut = join(outDir, iconsDir)
await rm(iconOut, { recursive: true, force: true })
await mkdir(iconOut, { recursive: true })
for (const [name, buf] of baked) await writeFile(join(iconOut, name), buf)
console.log(`图标 ${baked.length} 张 ${(iconBytes / 2 ** 20).toFixed(2)}MB -> ${cfg.output}/${iconsDir}`)

const manifest = {
  version: '',
  files,
  detect: { classes, names },
  icons: { dir: iconsDir, prefix: cfg.iconPrefix, count: baked.length, bytes: iconBytes, ext: 'webp' },
  backgrounds,
  generation: {
    ckpt_sha: bin.header.ckpt_sha ?? '',
    rows: bin.header.rows,
    dim: bin.header.dim,
  },
}
manifest.version = createHash('sha256')
  .update(Object.entries(files).map(([k, v]) => `${k}:${v.sha256}`).join('|'))
  .update(`|icons:${iconsDir}`)
  .update(`|bg:${Object.values(backgrounds).map((b) => b.sha256).join(',')}`)
  .digest('hex')
  .slice(0, 12)

await writeFile(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`manifest ${manifest.version} -> ${join(cfg.output, 'manifest.json')}`)
