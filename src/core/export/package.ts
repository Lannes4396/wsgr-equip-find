import type { Box, Slot } from '../types'
import { labelLines } from './labels'
import { checkClass, checkDetect } from './selfcheck'
import { buildCellsGt, type EquipTableMeta, type GtCell } from './testset'

export interface CropRect {
  x0: number
  y0: number
  w: number
  h: number
}

/** 从页面像素取一块 PNG；实现在 platform/canvas.ts，测试里可替换。 */
export interface CropSource {
  crop(rect: CropRect): Promise<Uint8Array>
}

/** 导出只关心框的位置与分类结果，框是谁给的（检测还是自定义装备）与导出无关。 */
export type ExportSlot = Pick<Slot, 'box' | 'cell'>

export interface PageInput {
  pageFile: string
  width: number
  height: number
  /** 页面的显示集合，顺序即导出顺序。 */
  boxes: ExportSlot[]
  pageBytes: Uint8Array
  crops: CropSource
}

export interface TestsetInput {
  pages: PageInput[]
  library: EquipTableMeta
  indexes: Set<number>
  classes: number
}

/** labels 与 cells 目录共用页面文件名（去扩展名），中文原样保留。 */
export function stemOf(pageFile: string): string {
  return pageFile.replace(/\.[^.]+$/, '')
}

export function cropRect(box: Box, width: number, height: number): CropRect | null {
  const x0 = Math.max(0, Math.floor(box.x0))
  const y0 = Math.max(0, Math.floor(box.y0))
  const x1 = Math.min(width, Math.ceil(box.x1))
  const y1 = Math.min(height, Math.ceil(box.y1))
  if (x1 <= x0 || y1 <= y0) return null
  return { x0, y0, w: x1 - x0, h: y1 - y0 }
}

function checkPages(pages: PageInput[]) {
  return pages.map((p) => ({
    stem: stemOf(p.pageFile),
    width: p.width,
    height: p.height,
    boxes: p.boxes.map((b) => ({
      box: b.box,
      cls: b.box.cls,
      index: b.cell?.index ?? null,
    })),
  }))
}

/**
 * 一份数据集：原图与 labels 训练检测模型，装备格抠图与 cells_gt.json 训练匹配模型，
 * 两者来自同一次标注，放进同一个包。
 */
export async function buildDataset(
  input: TestsetInput,
): Promise<{ files: Record<string, Uint8Array>; problems: string[] }> {
  const { pages, library, indexes, classes } = input
  const checked = checkPages(pages)
  const problems = [...checkDetect(checked, classes), ...checkClass(checked, indexes)]
  if (problems.length) return { files: {}, problems }

  const encoder = new TextEncoder()
  const files: Record<string, Uint8Array> = {}
  const gt: GtCell[] = []

  for (const page of pages) {
    const stem = stemOf(page.pageFile)
    files[`pages/${page.pageFile}`] = page.pageBytes
    files[`labels/${stem}.txt`] = encoder.encode(
      labelLines(
        page.boxes.map((b) => ({ box: b.box, cls: b.box.cls })),
        page.width,
        page.height,
      ),
    )
    for (const item of page.boxes) {
      if (item.box.cls === 2 || !item.cell) continue
      const rect = cropRect(item.box, page.width, page.height)
      if (!rect) continue
      const crop = `cells/${stem}/${String(gt.length).padStart(2, '0')}.png`
      files[crop] = await page.crops.crop(rect)
      gt.push({
        crop,
        page: page.pageFile,
        index: item.cell.index,
        name: item.cell.name,
      })
    }
  }

  files['cells_gt.json'] = encoder.encode(buildCellsGt(gt, library))
  return { files, problems: [] }
}
