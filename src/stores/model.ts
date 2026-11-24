import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { REQUIRED_ASSETS } from '@/core/manifest'
import type { EquipRecord } from '@/core/library'
import type { AssetName, Manifest } from '@/core/types'
import { ensureAsset, fetchManifest } from '@/platform/assets'

const MANIFEST_URL =
  import.meta.env.VITE_MANIFEST_URL || `${import.meta.env.BASE_URL}assets/manifest.json`

type LoadState = 'idle' | 'loading' | 'ready' | 'error'

export const useModelStore = defineStore('model', () => {
  const state = ref<LoadState>('idle')
  const progress = ref(0)
  const error = ref<string | null>(null)
  const manifest = ref<Manifest | null>(null)
  const buffers = shallowRef<Partial<Record<AssetName, ArrayBuffer>>>({})
  const equip = ref<EquipRecord[]>([])

  const busy = computed(() => state.value === 'loading')
  let inflight: Promise<void> | null = null

  async function load(): Promise<void> {
    if (state.value === 'ready') return
    if (inflight) return inflight
    inflight = download().finally(() => {
      inflight = null
    })
    return inflight
  }

  async function download(): Promise<void> {
    state.value = 'loading'
    error.value = null
    progress.value = 0
    let done = 0
    let total = 0
    try {
      const m = await fetchManifest(MANIFEST_URL)
      manifest.value = m
      total = REQUIRED_ASSETS.reduce((s, n) => s + m.files[n].bytes, 0)
      for (const name of REQUIRED_ASSETS) {
        const buf = await ensureAsset(m, MANIFEST_URL, name, (loaded) => {
          progress.value = total ? Math.min(1, (done + loaded) / total) : 0
        })
        buffers.value = { ...buffers.value, [name]: buf }
        done += m.files[name].bytes
      }
      progress.value = 1
      const eq = buffers.value.equip
      if (eq) equip.value = JSON.parse(new TextDecoder().decode(eq)) as EquipRecord[]
      state.value = 'ready'
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
      state.value = 'error'
    }
  }

  return { state, progress, error, manifest, buffers, equip, busy, load }
})
