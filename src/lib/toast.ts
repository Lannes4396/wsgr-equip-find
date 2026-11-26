import { ref } from 'vue'

export type ToastKind = 'info' | 'ok' | 'error'

export interface ToastItem {
  id: number
  kind: ToastKind
  text: string
}

const MAX_VISIBLE = 3

const items = ref<ToastItem[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let next = 1

function drop(id: number): void {
  const timer = timers.get(id)
  if (timer !== undefined) {
    clearTimeout(timer)
    timers.delete(id)
  }
  items.value = items.value.filter((t) => t.id !== id)
}

export function useToast() {
  /** 同一句话只保留一条，避免连点堆出一屏提示；最多同时 3 条。 */
  function push(text: string, kind: ToastKind = 'info', ms = 3200): void {
    const same = items.value.find((t) => t.text === text && t.kind === kind)
    const id = same ? same.id : next++
    if (same) {
      drop(id)
      items.value.push({ id, kind, text })
    } else {
      if (items.value.length >= MAX_VISIBLE) drop(items.value[0].id)
      items.value.push({ id, kind, text })
    }
    timers.set(
      id,
      setTimeout(() => drop(id), ms),
    )
  }

  return {
    items,
    dismiss: drop,
    info: (text: string) => push(text, 'info'),
    ok: (text: string) => push(text, 'ok'),
    error: (text: string) => push(text, 'error', 5200),
  }
}
