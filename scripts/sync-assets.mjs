#!/usr/bin/env node
// 把模型产物同步到 public/assets，把图标烤到星级底图上、编码成 WebP，并写带 sha256 的 manifest。
// 顺手校验产物之间的一致性：detect.onnx 的类别数与输出通道、embedded.bin 的表头与 classify.onnx。
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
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

// 产物目录保留上一版，图标烘焙与文件写入才能复用；收尾时再删掉这次 manifest 没引用的东西。
await mkdir(outDir, { recursive: true })

// 发布脚本对这三类做 brotli q9 预压缩，manifest 里记下实际传输量，启动页才不会把 26MB 当下载大小。
const COMPRESS_EXT = new Set(['.wasm', '.onnx', '.bin'])
let prevPacked = new Map()
try {
  const prev = JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'))
  prevPacked = new Map(Object.values(prev.files ?? {}).map((entry) => [entry.sha256, entry.packed]))
} catch {
  // 第一次同步没有上一版清单，全部现算
}

function packedSize(buf, ext, sha, label) {
  if (!COMPRESS_EXT.has(ext)) return buf.byteLength
  const cached = prevPacked.get(sha)
  if (Number.isInteger(cached) && cached > 0) return cached
  const started = Date.now()
  const out = brotliCompressSync(buf, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: buf.length },
  })
  console.log(
    `压缩 ${label} ${(buf.byteLength / 2 ** 20).toFixed(2)}MB -> ${(out.byteLength / 2 ** 20).toFixed(2)}MB（${Date.now() - started}ms）`,
  )
  return out.byteLength
}

const files = {}
const sources = Object.entries(cfg.modelFiles).map(([name, src]) => [name, resolve(modelsDir, src)])
sources.push(['equip', resolve(ROOT, cfg.equip)])
sources.push(['ort', resolve(ROOT, cfg.ortWasm)])

for (const [name, srcPath] of sources) {
  const raw = await readFile(srcPath)
  // 图鉴源文件按缩进写，便于直接看和 diff；下发的副本压成一行，775 条的缩进要多出 70KB。
  const buf = name === 'equip' ? Buffer.from(JSON.stringify(JSON.parse(raw.toString('utf8')))) : raw
  const ext = extname(srcPath)
  const sha = sha256(buf)
  const file = `${name}.${sha.slice(0, 8)}${ext}`
  await writeFile(join(outDir, file), buf)
  files[name] = { file, sha256: sha, bytes: buf.byteLength, packed: packedSize(buf, ext, sha, file) }
  console.log(`${basename(srcPath)} -> ${file}  ${(buf.byteLength / 2 ** 20).toFixed(2)}MB`)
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
// 烘一张图标要解码底图再编码 WebP，七百多张四十秒；源图与底图没变就复用上次的字节。
const iconCacheDir = resolve(ROOT, '.tmp/icon-cache')
await mkdir(iconCacheDir, { recursive: true })
let iconHits = 0

async function mtimeOf(path) {
  try {
    return (await stat(path)).mtimeMs
  } catch {
    return 0
  }
}

function cacheKey(parts) {
  return createHash('sha1').update(parts.join(':')).digest('hex')
}

async function bakeCached(key, produce) {
  const path = join(iconCacheDir, `${key}.webp`)
  try {
    const buf = await readFile(path)
    iconHits += 1
    return buf
  } catch {
    // 没缓存就现烤，烤完写回缓存
  }
  const buf = await produce()
  await writeFile(path, buf)
  return buf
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
  const src = join(iconDir, `${cfg.iconPrefix}${record.index}.png`)
  const key = cacheKey([basename(src), await mtimeOf(src), sha256(base), cfg.iconSize, cfg.plateSize, 'icon'])
  const out = await bakeCached(key, async () => {
    const icon = await sharp(src)
      .resize(cfg.iconSize, cfg.iconSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()
    return sharp(base)
      .composite([{ input: icon, left: inset, top: inset }])
      .webp({ quality: 90 })
      .toBuffer()
  })
  baked.push([`${cfg.iconPrefix}${record.index}.webp`, out])
  if (baked.length % 100 === 0) console.log(`图标 ${baked.length}/${drawable.length}`)
}

// 空格与非装备格没有装备原图，整格图案就是训练分类时用的那张贴图，直接缩放过去。
for (const [id, texture] of Object.entries(cfg.specialSlots ?? {})) {
  const index = Number(id)
  if (!embedded.has(index)) continue
  const src = join(textureDir, texture)
  const key = cacheKey([texture, await mtimeOf(src), cfg.plateSize, 'slot'])
  let out
  try {
    out = await bakeCached(key, () => sharp(src).resize(cfg.plateSize, cfg.plateSize).webp({ quality: 90 }).toBuffer())
  } catch {
    fail(`找不到 ${src}：非装备类的图标要用它烤`)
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
console.log(
  `图标 ${baked.length} 张 ${(iconBytes / 2 ** 20).toFixed(2)}MB -> ${cfg.output}/${iconsDir}（缓存命中 ${iconHits}/${baked.length}）`,
)

const manifest = {
  version: '',
  files,
  detect: { classes, names },
  icons: { dir: iconsDir, prefix: cfg.iconPrefix, count: baked.length, bytes: iconBytes, ext: 'webp' },
  generation: {
    ckpt_sha: bin.header.ckpt_sha ?? '',
    rows: bin.header.rows,
    dim: bin.header.dim,
  },
}
manifest.version = createHash('sha256')
  .update(Object.entries(files).map(([k, v]) => `${k}:${v.sha256}:${v.packed}`).join('|'))
  .update(`|icons:${iconsDir}`)
  .digest('hex')
  .slice(0, 12)

await writeFile(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`manifest ${manifest.version} -> ${join(cfg.output, 'manifest.json')}`)

// 上一版的模型、旧图标目录、历史上传留下的文件都在这里清掉，目录仍只含这次 manifest 引用的东西。
const keep = new Set([...Object.values(files).map((entry) => entry.file), iconsDir, 'manifest.json'])
for (const name of await readdir(outDir)) {
  if (keep.has(name)) continue
  await rm(join(outDir, name), { recursive: true, force: true })
  console.log(`清理 ${name}`)
}
