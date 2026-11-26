import { ref, type Ref } from 'vue'
import { shipClusters } from '@/core/ships'
import { useToast } from '@/lib/toast'
import { renderShare, type ShareRow } from '@/platform/share'
import { useSessionStore } from '@/stores/session'

export function useShare(bitmap: Ref<ImageBitmap | null>) {
  const session = useSessionStore()
  const toast = useToast()
  const sharing = ref(false)

  function rows(): ShareRow[] {
    const where = new Map<number, { fleet: number; ship: number }>()
    shipClusters(session.boxes.map((b) => b.box)).forEach((cluster) => {
      cluster.boxes.forEach((i) => {
        const box = session.boxes[i]
        if (box) where.set(box.id, { fleet: cluster.fleet + 1, ship: cluster.ship + 1 })
      })
    })

    const list = session.visible.filter((b) => b.box.cls === 0 && b.cell)
    const at = (id: number) => where.get(id) ?? { fleet: 1, ship: 1 }
    const fleets = new Set(list.map((b) => at(b.id).fleet)).size > 1
    const ships = new Set(list.map((b) => `${at(b.id).fleet}-${at(b.id).ship}`)).size > 1

    return list.map((b) => {
      const { fleet, ship } = at(b.id)
      const section = ships
        ? fleets
          ? `舰队${fleet} · 舰船${ship}`
          : `舰船${ship}`
        : fleets
          ? `舰队${fleet}`
          : undefined
      return { box: b.box, name: b.cell!.name, section }
    })
  }

  async function blob(): Promise<File | null> {
    const bmp = bitmap.value
    const list = rows()
    if (!bmp) return null
    if (!list.length) {
      toast.error('还没有识别出装备')
      return null
    }
    const data = await renderShare(bmp, list)
    return new File([data], '装备清单.png', { type: 'image/png' })
  }

  async function download(): Promise<void> {
    sharing.value = true
    try {
      const file = await blob()
      if (!file) return
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      a.rel = 'noopener'
      document.body.appendChild(a)
      a.click()
      setTimeout(() => {
        a.remove()
        URL.revokeObjectURL(url)
      }, 4000)
      toast.ok('图片已保存')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      sharing.value = false
    }
  }

  async function native(): Promise<void> {
    sharing.value = true
    try {
      const file = await blob()
      if (!file) return
      if (canNative && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: '装备识别清单' })
        return
      }
      await download()
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      sharing.value = false
    }
  }

  const canNative =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches

  return { sharing, download, native, canNative }
}
