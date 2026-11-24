import { computed, ref, type Ref } from 'vue'
import { buildTestset, stemOf } from '@/core/export/package'
import { packZip } from '@/core/export/testset'
import { useToast } from '@/lib/toast'
import { canvasCrops } from '@/platform/canvas'
import { useModelStore } from '@/stores/model'
import { useSessionStore } from '@/stores/session'

const FALLBACK = ['装备格', '非装备格', '容器']

export function useExport(bitmap: Ref<ImageBitmap | null>) {
  const session = useSessionStore()
  const model = useModelStore()
  const toast = useToast()
  const problems = ref<string[]>([])
  const exporting = ref(false)

  const classNames = computed(() => {
    const names = model.manifest?.detect?.names
    if (!names) return FALLBACK
    return Object.keys(names)
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => names[k])
  })

  const rowOfIndex = computed(() => new Map(model.equip.map((e) => [e.index, e.row])))

  async function exportZip(): Promise<void> {
    const bmp = bitmap.value
    const file = session.file
    if (!bmp || !file || !session.active) return
    problems.value = []
    exporting.value = true
    try {
      const { files, problems: errs } = await buildTestset({
        pageFile: file.name,
        width: session.width,
        height: session.height,
        boxes: session.boxes,
        pageBytes: new Uint8Array(await file.arrayBuffer()),
        crops: canvasCrops(bmp),
        library: {
          path: 'equip.json',
          sha: model.manifest?.files.equip.sha256.slice(0, 12) ?? '',
          classes: model.equip.length,
        },
        rowOfIndex: rowOfIndex.value,
        classes: classNames.value.length,
      })
      if (errs.length) {
        problems.value = errs
        toast.error(`自检发现 ${errs.length} 个问题，未导出`)
        return
      }
      const zip = await packZip(files)
      const url = URL.createObjectURL(zip)
      const a = document.createElement('a')
      a.href = url
      a.download = `${stemOf(file.name)}.zip`
      a.click()
      URL.revokeObjectURL(url)
      toast.ok(`已导出 ${stemOf(file.name)}.zip`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      exporting.value = false
    }
  }

  return { problems, exporting, classNames, rowOfIndex, exportZip }
}
