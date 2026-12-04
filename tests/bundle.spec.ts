import { describe, expect, it } from 'vitest'
import type { Manifest } from '@/core/types'
import { bundleName, bundlePlan, bundleReadme } from '@/core/bundle'

const entry = (file: string, bytes: number) => ({ file, sha256: 'a'.repeat(64), bytes })

const manifest: Manifest = {
  version: '9a33f56fb97d',
  files: {
    detect: entry('detect.851953cf.onnx', 1000),
    classify: entry('classify.98f35d0b.onnx', 2000),
    library: entry('library.bc8b1ee3.bin', 3000),
    equip: entry('equip.50f2578f.json', 4000),
    ort: entry('ort.4b884c20.wasm', 5000),
  },
  icons: { dir: 'icons-efe13b9c', prefix: 'equip_large_', count: 3, ext: 'webp' },
}

const options = { base: 'https://cdn.example.com/assets/', manifestUrl: 'https://cdn.example.com/assets/manifest.json', indices: [1, 2, -1] }

describe('bundlePlan', () => {
  const files = bundlePlan(manifest, options)
  const byPath = new Map(files.map((f) => [f.path, f]))

  it('包内路径与 public/assets 一致，先放 manifest', () => {
    expect(files[0]).toMatchObject({ path: 'manifest.json', required: true })
    expect(byPath.get('detect.851953cf.onnx')).toMatchObject({
      url: 'https://cdn.example.com/assets/detect.851953cf.onnx',
      bytes: 1000,
      required: true,
    })
  })

  it('不含 onnxruntime', () => {
    expect(files.some((f) => f.path.includes('ort'))).toBe(false)
  })

  it('图标按 dir/prefix+编号+扩展名 拼路径，缺一张不影响成包', () => {
    expect(byPath.get('icons-efe13b9c/equip_large_-1.webp')).toMatchObject({
      url: 'https://cdn.example.com/assets/icons-efe13b9c/equip_large_-1.webp',
      required: false,
    })
    expect(byPath.has('icons-efe13b9c/equip_large_2.webp')).toBe(true)
    expect(files.length).toBe(1 + 4 + 3)
  })

  it('没有图标清单时只打文件', () => {
    const plain = bundlePlan({ ...manifest, icons: undefined }, options)
    expect(plain.map((f) => f.path)).toEqual([
      'manifest.json',
      'detect.851953cf.onnx',
      'classify.98f35d0b.onnx',
      'library.bc8b1ee3.bin',
      'equip.50f2578f.json',
    ])
  })
})

describe('bundleName', () => {
  it('带 manifest 版本号', () => {
    expect(bundleName(manifest)).toBe('wsgrequip-assets-9a33f56fb97d.zip')
  })
})

describe('bundleReadme', () => {
  const text = bundleReadme(manifest, '生成于 2026-12-02')

  it('写清版本、结构与 ort 缺席时怎么办', () => {
    expect(text).toContain('9a33f56fb97d')
    expect(text).toContain('生成于 2026-12-02')
    expect(text).toContain('manifest.files.ort 同名的 ort.4b884c20.wasm')
  })

  it('带上数据来源与许可', () => {
    expect(text).toContain('CC BY-NC-SA')
    expect(text).toContain('https://www.zjsnrwiki.com/wiki')
    expect(text).toContain('幻萌网络')
  })
})
