import { ref } from 'vue'

export type ToastKind = 'info' | 'ok' | 'error'

export interface ToastItem {
  id: number
  kind: ToastKind
  text: string
}

const items = ref<ToastItem[]>([])
let next = 1

export function useToast() {
  function push(text: string, kind: ToastKind = 'info', ms = 3200): void {
    const id = next++
    items.value.push({ id, kind, text })
    window.setTimeout(() => {
      items.value = items.value.filter((t) => t.id !== id)
    }, ms)
  }

  return {
    items,
    info: (text: string) => push(text, 'info'),
    ok: (text: string) => push(text, 'ok'),
    error: (text: string) => push(text, 'error', 5200),
  }
}
