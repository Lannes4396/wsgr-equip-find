import { computed, ref } from 'vue'
import { groupShips } from '@/core/ships'
import type { FrameId, PageModel, Slot } from '@/core/types'
import {
  buildDataset,
  stemOf,
  type PageInput,
} from '@/core/export/package'
import { checkClass, checkDetect } from '@/core/export/selfcheck'
import { packZip } from '@/core/export/testset'
import { canvasCrops } from '@/platform/canvas'
import { useModelStore } from '@/stores/model'
import { pageSlots } from '@/core/slots'
import { useSessionStore } from '@/stores/session'

const FALLBACK = ['装备格', '非装备格', '容器']

function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name)
    return name
  }
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let i = 2
  while (used.has(`${stem}-${i}${ext}`)) i += 1
  const next = `${stem}-${i}${ext}`
  used.add(next)
  return next
}

/**
 * 显示集合里每个框在文案里的称呼。编号归船内 1–4，同一页会重复出现「#2」，
 * 所以自检文案与定位都靠这张表对回具体那一格；自定义装备与容器不编号，各自另编。
 */
function labelsOf(page: PageModel, slots: Slot[]): Map<FrameId, string> {
  const loose = new Set(page.edits.added.map((f) => f.id))
  const { numbers } = groupShips(slots, loose)
  const labels = new Map<FrameId, string>()
  let drawn = 0
  let containers = 0
  for (const slot of slots) {
    const numbered = numbers.get(slot.id)
    if (numbered) {
      labels.set(slot.id, String(numbered.index))
      continue
    }
    if (loose.has(slot.id)) {
      drawn += 1
      labels.set(slot.id, `自定义${drawn}`)
      continue
    }
    // 剩下的只有容器：groupShips 跳过的就是 cls 2。
    containers += 1
    labels.set(slot.id, `容器${containers}`)
  }
  return labels
}

/** 只读要导出的那些页面；识别页与标注页各有一份，由调用方决定用哪一份。 */
export function useExport(session: Pick<ReturnType<typeof useSessionStore>, 'pages'> = useSessionStore()) {
  const model = useModelStore()
  const exporting = ref(false)
  const note = ref<string | null>(null)
  const lastExport = ref<{ file: string; pages: number; boxes: number } | null>(null)
  const failure = ref<string | null>(null)

  const classNames = computed(() => {
    const names = model.manifest?.detect?.names
    if (!names) return FALLBACK
    return Object.keys(names)
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => names[k])
  })

  const indexes = computed(() => new Set(model.equip.map((e) => e.index)))

  /** 导出的单位是页：文件名、显示集合，以及每个框在文案里的序号。 */
  const pages = computed(() => {
    const used = new Set<string>()
    return session.pages.map((page) => {
      const name = uniqueName(page.file.name, used)
      const slots = pageSlots(page)
      return {
        id: page.id,
        page,
        name,
        stem: stemOf(name),
        width: page.width,
        height: page.height,
        slots,
        labels: labelsOf(page, slots),
      }
    })
  })

  const checked = computed(() =>
    pages.value.map((item) => ({
      stem: item.stem,
      width: item.width,
      height: item.height,
      boxes: item.slots.map((slot) => ({
        box: slot.box,
        cls: slot.box.cls,
        index: slot.cell?.index ?? null,
        label: item.labels.get(slot.id),
      })),
    })),
  )

  /** 一份数据集：检测部分查框与类别，分类部分查装备格有没有指定库里的装备。 */
  const detectProblems = computed(() => checkDetect(checked.value, classNames.value.length))
  const classProblems = computed(() => checkClass(checked.value, indexes.value))
  const problems = computed(() => [...detectProblems.value, ...classProblems.value])

  async function pageInputs(): Promise<{ inputs: PageInput[]; bitmaps: ImageBitmap[] }> {
    const bitmaps: ImageBitmap[] = []
    const inputs: PageInput[] = []
    for (const [i, item] of pages.value.entries()) {
      note.value = `读取页面 ${i + 1}/${pages.value.length}`
      let bitmap: ImageBitmap
      try {
        bitmap = await createImageBitmap(item.page.file)
      } catch {
        throw new Error(`${item.name} 打不开，换成 PNG/JPG 再导`)
      }
      bitmaps.push(bitmap)
      inputs.push({
        pageFile: item.name,
        width: item.width,
        height: item.height,
        boxes: item.slots,
        pageBytes: new Uint8Array(await item.page.file.arrayBuffer()),
        crops: canvasCrops(bitmap),
      })
    }
    return { inputs, bitmaps }
  }

  async function exportDataset(): Promise<void> {
    if (!session.pages.length || problems.value.length) return
    exporting.value = true
    lastExport.value = null
    failure.value = null
    let bitmaps: ImageBitmap[] = []
    try {
      const loaded = await pageInputs()
      bitmaps = loaded.bitmaps
      const inputs = loaded.inputs
      note.value = '打包 zip'
      const { files, problems: built } = await buildDataset({
        pages: inputs,
        library: {
          path: 'equip.json',
          sha: model.manifest?.files.equip.sha256.slice(0, 12) ?? '',
          classes: model.equip.length,
        },
        indexes: indexes.value,
        classes: classNames.value.length,
      })
      if (built.length) {
        failure.value = `自检发现 ${built.length} 个问题，未导出`
        return
      }
      const zip = await packZip(files)
      const url = URL.createObjectURL(zip)
      const a = document.createElement('a')
      a.href = url
      a.download = inputs.length > 1 ? `数据集-${inputs.length}页.zip` : `${stemOf(inputs[0].pageFile)}-数据集.zip`
      document.body.appendChild(a)
      a.click()
      setTimeout(() => {
        a.remove()
        URL.revokeObjectURL(url)
      }, 4000)
      lastExport.value = {
        file: a.download,
        pages: inputs.length,
        boxes: inputs.reduce((s, p) => s + p.boxes.length, 0),
      }
    } catch (e) {
      failure.value = e instanceof Error ? e.message : String(e)
    } finally {
      bitmaps.forEach((b) => b.close())
      note.value = null
      exporting.value = false
    }
  }

  /** 文案里的 `名称#序号` 回到具体那一格；序号是船内编号，按显示集合里的称呼对。 */
  function locate(text: string): { pageId: string; frameId: FrameId } | null {
    const m = /^(.*)#([^#\s]+)/.exec(text)
    if (!m) return null
    const page = pages.value.find((p) => p.stem === m[1])
    if (!page) return null
    const slot = page.slots.find((s) => page.labels.get(s.id) === m[2])
    return slot ? { pageId: page.id, frameId: slot.id } : null
  }

  return {
    problems,
    detectProblems,
    classProblems,
    exporting,
    note,
    lastExport,
    failure,
    classNames,
    exportDataset,
    locate,
  }
}
