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
      const bmp = await createImageBitmap(f)
      if (file.value === f) bitmap.value = bmp
      else bmp.close()
    },
    { immediate: true },
  )

  onBeforeUnmount(() => bitmap.value?.close())

  return bitmap
}
