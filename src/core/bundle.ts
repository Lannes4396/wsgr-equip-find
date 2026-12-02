import type { Manifest } from './types'

export interface BundleFile {
  /** 包内路径，与 public/assets 下的相对结构一致。 */
  path: string
  url: string
  bytes?: number
  /** 缺了这份包就装不起来，图标之类的缺一两张只是没图。 */
  required: boolean
}

export interface BundlePlanOptions {
  base: string
  manifestUrl: string
  /** 要打进去的图标编号，含特殊槽的负编号。 */
  indices: number[]
}

/**
 * 资源包内容：manifest 引用的文件加全部图标，按 public/assets 的结构摆放。
 * onnxruntime 有 14MB 且各家自带的地址不同，不进包，由使用方自行放置。
 */
export function bundlePlan(manifest: Manifest, options: BundlePlanOptions): BundleFile[] {
  const files: BundleFile[] = [
    { path: 'manifest.json', url: options.manifestUrl, required: true },
  ]
  for (const [name, entry] of Object.entries(manifest.files)) {
    if (name === 'ort') continue
    files.push({ path: entry.file, url: new URL(entry.file, options.base).href, bytes: entry.bytes, required: true })
  }
  for (const entry of Object.values(manifest.backgrounds ?? {})) {
    files.push({ path: entry.file, url: new URL(entry.file, options.base).href, bytes: entry.bytes, required: false })
  }
  const icons = manifest.icons
  if (icons) {
    for (const index of options.indices) {
      const path = `${icons.dir}/${icons.prefix}${index}.${icons.ext}`
      files.push({ path, url: new URL(path, options.base).href, required: false })
    }
  }
  return files
}

export function bundleName(manifest: Manifest): string {
  return `wsgrequip-assets-${manifest.version}.zip`
}

/** 包里附一份说明：结构与许可，省得别人拿到文件不知道怎么用。 */
export function bundleReadme(manifest: Manifest, line: string): string {
  const ort = manifest.files.ort?.file ?? 'ort.wasm'
  return [
    'WSGR 装备识别器 · 资源包',
    `manifest 版本 ${manifest.version}`,
    line,
    '',
    '解压后与 public/assets 的结构一致，manifest.json 是索引，里面的 file 指向同目录的文件。',
    '把整个目录放到静态托管上，再让前端读这份 manifest.json 即可。',
    '',
    `本包不含 onnxruntime 的 wasm。部署时需要把与 manifest.files.ort 同名的 ${ort} 放到同目录，`,
    '来源是 onnxruntime-web 发行包里的 ort-wasm-simd-threaded.wasm。',
    '',
    '数据来源：舰R百科（CC BY-NC-SA 3.0，署名-非商业性使用-相同方式共享）、NGA 战利品兑换指南（版权归作者）。',
    '转载或再分发这些数据须署名 https://www.zjsnrwiki.com/wiki 、以相同方式共享、不得商用。',
    '《战舰少女R》的名称与美术资源版权归幻萌网络。',
  ].join('\n')
}
