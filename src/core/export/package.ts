import type { Box, EditBox } from '../types'
import { labelLines } from './labels'
import { selfCheck } from './selfcheck'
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

export interface TestsetInput {
  pageFile: string
  width: number
  height: number
  boxes: EditBox[]
  pageBytes: Uint8Array
  crops: CropSource
  library: EquipTableMeta
  rowOfIndex: Map<number, number>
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

/** 生成测试集压缩包条目；检查不通过时返回空 files 与全部问题。 */
export async function buildTestset(
  input: TestsetInput,
): Promise<{ files: Record<string, Uint8Array>; problems: string[] }> {
  const { pageFile, width, height, boxes, pageBytes, crops, library, rowOfIndex, classes } = input
  const stem = stemOf(pageFile)

  const problems = selfCheck(
    [
      {
        stem,
        width,
        height,
        boxes: boxes.map((b) => ({
          box: b.box,
          cls: b.box.cls,
          index: b.cell?.index ?? null,
          row: b.cell?.row ?? null,
        })),
      },
    ],
    rowOfIndex,
    classes,
  )
  if (problems.length) return { files: {}, problems }

  const encoder = new TextEncoder()
  const files: Record<string, Uint8Array> = {}
  files[`pages/${pageFile}`] = pageBytes
  files[`labels/${stem}.txt`] = encoder.encode(
    labelLines(
      boxes.map((b) => ({ box: b.box, cls: b.box.cls })),
      width,
      height,
    ),
  )

  const gt: GtCell[] = []
  for (const item of boxes) {
    if (item.box.cls !== 0 || !item.cell) continue
    const rect = cropRect(item.box, width, height)
    if (!rect) continue
    const crop = `cells/${stem}/${String(gt.length).padStart(2, '0')}.png`
    files[crop] = await crops.crop(rect)
    gt.push({
      crop,
      page: pageFile,
      index: item.cell.index,
      row: item.cell.row,
      name: item.cell.name,
    })
  }

  files['cells_gt.json'] = encoder.encode(buildCellsGt(gt, library))
  return { files, problems: [] }
}
