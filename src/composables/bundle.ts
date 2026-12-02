import { reactive } from 'vue'
import { strToU8, zip } from 'fflate'
import { bundleName, bundlePlan, bundleReadme, type BundleFile } from '@/core/bundle'
import { useToast } from '@/lib/toast'
import { useModelStore } from '@/stores/model'

export function useResourceBundle() {
  const model = useModelStore()
  const toast = useToast()
  const state = reactive({ working: false, done: 0, total: 0, skipped: 0 })

  async function read(file: BundleFile): Promise<Uint8Array | null> {
    try {
      const res = await fetch(file.url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return new Uint8Array(await res.arrayBuffer())
    } catch (e) {
      if (file.required) throw new Error(`${file.path} 没取到：${e instanceof Error ? e.message : String(e)}`)
      return null
    }
  }

  function save(data: Uint8Array, name: string): void {
    const blob = new Blob([data as unknown as BlobPart], { type: 'application/zip' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function start(): Promise<void> {
    const manifest = model.manifest
    if (!manifest || state.working || model.state !== 'ready') return
    const indices = [...model.equip.map((item) => item.index), -1, -2]
    const files = bundlePlan(manifest, {
      base: model.assetBase,
      manifestUrl: model.manifestUrl,
      indices,
    })
    state.working = true
    state.done = 0
    state.skipped = 0
    state.total = files.length + 1
    try {
      const entries: Record<string, Uint8Array> = {}
      for (const file of files) {
        const body = await read(file)
        if (body) entries[file.path] = body
        else state.skipped += 1
        state.done += 1
      }
      entries['README.txt'] = strToU8(bundleReadme(manifest, `生成于 ${new Date().toLocaleString('zh-CN')}`))
      state.done += 1
      const archive = await new Promise<Uint8Array>((resolve, reject) => {
        zip(entries, { level: 0 }, (err, data) => (err ? reject(err) : resolve(data)))
      })
      save(archive, bundleName(manifest))
      toast.ok(state.skipped ? `资源包已开始下载，${state.skipped} 份文件没取到（缺图之类，不影响识别）` : '资源包已开始下载')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      state.working = false
    }
  }

  return { state, start }
}
