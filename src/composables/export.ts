import { computed, ref } from 'vue'
import {
  buildDataset,
  stemOf,
  type PageInput,
} from '@/core/export/package'
import { checkClass, checkDetect } from '@/core/export/selfcheck'
import { packZip } from '@/core/export/testset'
import { canvasCrops } from '@/platform/canvas'
import { useModelStore } from '@/stores/model'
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

export function useExport() {
  const session = useSessionStore()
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

  const checked = computed(() => {
    const used = new Set<string>()
    return session.pages.map((page) => ({
      stem: stemOf(uniqueName(page.file.name, used)),
      width: page.width,
      height: page.height,
      boxes: page.boxes.map((b) => ({
        box: b.box,
        cls: b.box.cls,
        index: b.cell?.index ?? null,
      })),
    }))
  })

  /** 一份数据集：检测部分查框与类别，分类部分查装备格有没有指定库里的装备。 */
  const detectProblems = computed(() => checkDetect(checked.value, classNames.value.length))
  const classProblems = computed(() => checkClass(checked.value, indexes.value))
  const problems = computed(() => [...detectProblems.value, ...classProblems.value])

  async function pageInputs(): Promise<{ inputs: PageInput[]; bitmaps: ImageBitmap[] }> {
    const bitmaps: ImageBitmap[] = []
    const inputs: PageInput[] = []
    const used = new Set<string>()
    for (const [i, page] of session.pages.entries()) {
      note.value = `读取页面 ${i + 1}/${session.pages.length}`
      let bitmap: ImageBitmap
      try {
        bitmap = await createImageBitmap(page.file)
      } catch {
        throw new Error(`${page.file.name} 打不开，换成 PNG/JPG 再导`)
      }
      bitmaps.push(bitmap)
      inputs.push({
        pageFile: uniqueName(page.file.name, used),
        width: page.width,
        height: page.height,
        boxes: page.boxes,
        pageBytes: new Uint8Array(await page.file.arrayBuffer()),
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

  function locate(text: string): { pageId: string; boxId: number } | null {
    const m = /^(.*)#(\d+)/.exec(text)
    if (!m) return null
    const used = new Set<string>()
    for (const page of session.pages) {
      if (stemOf(uniqueName(page.file.name, used)) !== m[1]) continue
      const box = page.boxes[Number(m[2]) - 1]
      return box ? { pageId: page.id, boxId: box.id } : null
    }
    return null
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
