import { ref, type Ref } from 'vue'
import { groupShips } from '@/core/ships'
import type { Box, PageModel } from '@/core/types'
import { useToast } from '@/lib/toast'
import { renderShare, type ShareRow } from '@/platform/share'
import { pageSlots } from '@/core/slots'
import { useSessionStore } from '@/stores/session'

interface Named {
  box: Box
  name: string
  fleet: number
  ship: number
  n: number
}

export function useShare(
  bitmap: Ref<ImageBitmap | null>,
  session: Pick<ReturnType<typeof useSessionStore>, 'active'> = useSessionStore(),
) {
  const toast = useToast()
  const sharing = ref(false)

  /** 只列匹配到装备的格子：自定义装备在 loose 里不进船，空槽与容器没有名字。 */
  function named(page: PageModel): Named[] {
    const loose = new Set(page.edits.added.map((f) => f.id))
    const { fleets, numbers } = groupShips(pageSlots(page), loose)
    const list: Named[] = []
    for (const fleet of fleets) {
      for (const ship of fleet.ships) {
        for (const slot of ship.cells) {
          if (slot.box.cls !== 0) continue
          const info = slot.cell
          const numbered = numbers.get(slot.id)
          if (!info || info.index < 0 || !numbered) continue
          list.push({ box: slot.box, name: info.name, fleet: ship.fleet, ship: ship.ship, n: numbered.index })
        }
      }
    }
    return list
  }

  function rows(): ShareRow[] {
    const page = session.active
    if (!page) return []
    const list = named(page)
    const fleets = new Set(list.map((x) => x.fleet)).size > 1
    const ships = new Set(list.map((x) => `${x.fleet}-${x.ship}`)).size > 1

    return list.map(({ box, name, fleet, ship, n }) => {
      const section = ships
        ? fleets
          ? `舰队${fleet + 1} · 舰船${ship + 1}`
          : `舰船${ship + 1}`
        : fleets
          ? `舰队${fleet + 1}`
          : undefined
      return { box, name, section, n }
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
