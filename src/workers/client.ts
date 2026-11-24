import type { LoadAssets, RecognizePayload, RecognizeResult, WorkerRequest, WorkerResponse } from './protocol'

interface Waiter {
  resolve: (value: unknown) => void
  reject: (reason: Error) => void
}

export class InferClient {
  private worker: Worker | null = null
  private seq = 0
  private pending = new Map<number, Waiter>()

  private ensure(): Worker {
    if (this.worker) return this.worker
    const w = new Worker(new URL('./infer.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const msg = ev.data
      const waiter = this.pending.get(msg.id)
      if (!waiter) return
      this.pending.delete(msg.id)
      if (msg.type === 'error') waiter.reject(new Error(msg.message))
      else if (msg.type === 'result') waiter.resolve(msg.payload)
      else waiter.resolve(undefined)
    }
    w.onerror = (ev) => {
      for (const waiter of this.pending.values()) waiter.reject(new Error(ev.message || 'worker 崩溃'))
      this.pending.clear()
    }
    this.worker = w
    return w
  }

  private post<T>(msg: { type: 'load'; payload: LoadAssets } | { type: 'recognize'; payload: RecognizePayload }, transfer: Transferable[] = []): Promise<T> {
    const id = ++this.seq
    const w = this.ensure()
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      w.postMessage({ id, ...msg } satisfies WorkerRequest, transfer)
    })
  }

  load(assets: LoadAssets): Promise<void> {
    return this.post<void>({ type: 'load', payload: assets })
  }

  recognize(payload: RecognizePayload): Promise<RecognizeResult> {
    return this.post<RecognizeResult>({ type: 'recognize', payload }, [payload.bitmap])
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.pending.clear()
  }
}
