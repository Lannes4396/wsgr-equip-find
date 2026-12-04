import { onBeforeUnmount, shallowRef, watch, type ComputedRef, type Ref } from 'vue'

export function usePageBitmap(file: Ref<File | null> | ComputedRef<File | null>) {
  const bitmap = shallowRef<ImageBitmap | null>(null)

  watch(
    file,
    async (f) => {
      const old = bitmap.value
      bitmap.value = null
      old?.close()
      if (!f) return
      let bmp: ImageBitmap
      try {
        bmp = await createImageBitmap(f)
      } catch {
        // 本机存下来的图可能已经坏了：画布留空，让用户重新拖一次图，不要把整页带崩。
        return
      }
      if (file.value === f) bitmap.value = bmp
      else bmp.close()
    },
    { immediate: true },
  )

  onBeforeUnmount(() => bitmap.value?.close())

  return bitmap
}
