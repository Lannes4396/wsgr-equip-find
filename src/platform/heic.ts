/**
 * 浏览器自己解不了 HEIC：iPhone 相册的原图直接拖进来时 `createImageBitmap` 会失败。
 * 解码器有 1.3MB，只在真的遇到 HEIC 时才动态加载，不进首屏。
 */
export async function heicToBlob(file: Blob): Promise<Blob> {
  const { default: heic2any } = await import('heic2any')
  const out = await heic2any({ blob: file, toType: 'image/png' })
  return Array.isArray(out) ? out[0] : out
}
