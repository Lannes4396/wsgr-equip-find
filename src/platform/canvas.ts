import type { CropRect, CropSource } from '../core/export/package'

export function canvasCrops(bitmap: ImageBitmap): CropSource {
  const canvas = new OffscreenCanvas(1, 1)
  return {
    async crop(rect: CropRect): Promise<Uint8Array> {
      canvas.width = rect.w
      canvas.height = rect.h
      const g = canvas.getContext('2d')
      if (!g) throw new Error('无法创建 2D 上下文')
      g.drawImage(bitmap, rect.x0, rect.y0, rect.w, rect.h, 0, 0, rect.w, rect.h)
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      return new Uint8Array(await blob.arrayBuffer())
    },
  }
}
