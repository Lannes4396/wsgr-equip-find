import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { REQUIRED_ASSETS } from '@/core/manifest'
import { type EquipMeta, type EquipRecord, type Library, parseEquipFile, parseLibrary } from '@/core/library'
import type { AssetName, Manifest } from '@/core/types'
import { similarSlots } from '@/core/match'
import { ensureAsset, fetchManifest, pruneCache } from '@/platform/assets'

const LOCAL_MANIFEST = `${import.meta.env.BASE_URL}assets/manifest.json`
/** 开发时读 `npm run sync` 产出的本地副本；要连远端就设 VITE_MANIFEST_DEV。 */
const MANIFEST_URL =
  import.meta.env.DEV && !import.meta.env.VITE_MANIFEST_DEV
    ? LOCAL_MANIFEST
    : import.meta.env.VITE_MANIFEST_URL || LOCAL_MANIFEST

type LoadState = 'idle' | 'loading' | 'ready' | 'error'

export const useModelStore = defineStore('model', () => {
  const state = ref<LoadState>('idle')
  const progress = ref(0)
  const stage = ref('')
  const totalBytes = ref(0)
  const error = ref<string | null>(null)
  const manifest = ref<Manifest | null>(null)
  const buffers = shallowRef<Partial<Record<AssetName, ArrayBuffer>>>({})
  const equip = ref<EquipRecord[]>([])
  const equipMeta = ref<EquipMeta | null>(null)

  const busy = computed(() => state.value === 'loading')
  const byIndex = computed(() => new Map(equip.value.map((e) => [e.index, e])))
  let inflight: Promise<void> | null = null

  /** 嵌入矩阵与图鉴的对应关系由 bin 表头决定，只在用到相近装备时读一次。 */
  const embedding = computed<Library | null>(() => {
    const bin = buffers.value.library
    const json = buffers.value.equip
    if (!bin || !json) return null
    try {
      return parseLibrary(new TextDecoder().decode(json), bin)
    } catch {
      return null
    }
  })

  function similarTo(index: number, k = 6): EquipRecord[] {
    const lib = embedding.value
    if (!lib) return []
    const slot = lib.indices.indexOf(index)
    if (slot < 0) return []
    return similarSlots(lib.bank, lib.rows, lib.dim, slot, k).map((hit) => lib.records[hit.slot])
  }

  const assetBase = computed(() => {
    const m = manifest.value
    const url = new URL(MANIFEST_URL, window.location.href)
    return m?.base || new URL('.', url).href
  })

  function iconUrl(index: number): string | null {
    const m = manifest.value
    if (!m?.icons) return null
    const ext = m.icons.ext ?? 'png'
    return `${assetBase.value}${m.icons.dir}/${m.icons.prefix}${index}.${ext}`
  }

  function backgroundUrl(kind: 'light' | 'dark'): string | null {
    const entry = manifest.value?.backgrounds?.[kind]
    return entry ? `${assetBase.value}${entry.file}` : null
  }

  async function load(): Promise<void> {
    if (state.value === 'ready') return
    if (inflight) return inflight
    const missing = typeof OffscreenCanvas === 'undefined' ? 'OffscreenCanvas' : typeof WebAssembly === 'undefined' ? 'WebAssembly' : ''
    if (missing) {
      error.value = `这个浏览器缺少 ${missing}，识别跑不起来；换成新版 Chrome、Edge 或 Safari 再打开`
      state.value = 'error'
      return
    }
    inflight = download().finally(() => {
      inflight = null
    })
    return inflight
  }

  async function download(): Promise<void> {
    state.value = 'loading'
    error.value = null
    progress.value = 0
    stage.value = '正在检查更新'
    let done = 0
    let total = 0
    try {
      const m = await fetchManifest(MANIFEST_URL)
      manifest.value = m
      total = REQUIRED_ASSETS.reduce((s, n) => s + m.files[n].bytes, 0)
      totalBytes.value = total
      for (const name of REQUIRED_ASSETS) {
        stage.value = '正在下载'
        const buf = await ensureAsset(m, MANIFEST_URL, name, (loaded) => {
          progress.value = total ? Math.min(1, (done + loaded) / total) : 0
        })
        buffers.value = { ...buffers.value, [name]: buf }
        done += m.files[name].bytes
      }
      stage.value = '正在启动'
      progress.value = 1
      const eq = buffers.value.equip
      if (eq) {
        const file = parseEquipFile(new TextDecoder().decode(eq))
        equip.value = file.items
        equipMeta.value = file.meta
      }
      state.value = 'ready'
      void pruneCache(m).catch(() => undefined)
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e)
      error.value = `${stage.value.replace('正在', '')}失败：${detail}`
      state.value = 'error'
    }
  }

  const CLASS_TEXT = ['装备格', '非装备格', '容器']
  const clsLabel = computed(() => (cls: number) => {
    const raw = manifest.value?.detect?.names?.[String(cls)] ?? ''
    return CLASS_TEXT[cls] ?? raw ?? String(cls)
  })

  return {
    state,
    progress,
    stage,
    totalBytes,
    error,
    manifest,
    buffers,
    equip,
    equipMeta,
    byIndex,
    similarTo,
    clsLabel,
    busy,
    load,
    iconUrl,
    backgroundUrl,
    assetBase,
    manifestUrl: MANIFEST_URL,
  }
})

