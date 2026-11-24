import type { Box, CellInfo } from '../core/types'

export interface LoadAssets {
  detect: ArrayBuffer
  classify: ArrayBuffer
  library: ArrayBuffer
  equip: ArrayBuffer
  ort: ArrayBuffer
}

export interface RecognizePayload {
  bitmap: ImageBitmap
  /** null = 整页；否则只检测该矩形（页面坐标） */
  rect: Box | null
  conf: number
  iou: number
}

export interface RecognizeResult {
  /** 页面坐标；与 cells 等长、按索引对应 */
  boxes: Box[]
  cells: (CellInfo | null)[]
}

export type WorkerRequest =
  | { id: number; type: 'load'; payload: LoadAssets }
  | { id: number; type: 'recognize'; payload: RecognizePayload }

export type WorkerResponse =
  | { id: number; type: 'loaded' }
  | { id: number; type: 'result'; payload: RecognizeResult }
  | { id: number; type: 'error'; message: string }
