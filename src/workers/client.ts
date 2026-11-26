import type {
  ClassifyPayload,
  LoadAssets,
  RecognizePayload,
  RecognizeProgress,
  RecognizeResult,
  WorkerRequest,
  WorkerResponse,
} from './protocol'

interface Waiter {
  resolve: (value: unknown) => void
  reject: (reason: Error) => void
}

export class InferClient {
  private worker: Worker | null = null
  private seq = 0
  private pending = new Map<number, Waiter>()
  private progress = new Map<number, (p: RecognizeProgress) => void>()

  private ensure(): Worker {
    if (this.worker) return this.worker
    const w = new Worker(new URL('./infer.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const msg = ev.data
      if (msg.type === 'progress') {
        this.progress.get(msg.id)?.(msg.progress)
        return
      }
      const waiter = this.pending.get(msg.id)
      if (!waiter) return
      this.pending.delete(msg.id)
      this.progress.delete(msg.id)
      if (msg.type === 'error') waiter.reject(new Error(msg.message))
      else if (msg.type === 'result') waiter.resolve(msg.payload)
      else waiter.resolve(undefined)
    }
    w.onerror = (ev) => {
      for (const waiter of this.pending.values()) waiter.reject(new Error(ev.message || 'worker 崩溃'))
      this.pending.clear()
      this.progress.clear()
    }
    this.worker = w
    return w
  }

  private post<T>(
    msg:
      | { type: 'load'; payload: LoadAssets }
      | { type: 'recognize'; payload: RecognizePayload }
      | { type: 'detect'; payload: RecognizePayload }
      | { type: 'classify'; payload: ClassifyPayload },
    transfer: Transferable[] = [],
    onProgress?: (p: RecognizeProgress) => void,
  ): Promise<T> {
    const id = ++this.seq
    const w = this.ensure()
    if (onProgress) this.progress.set(id, onProgress)
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      w.postMessage({ id, ...msg } satisfies WorkerRequest, transfer)
    })
  }

  load(assets: LoadAssets): Promise<void> {
    return this.post<void>({ type: 'load', payload: assets })
  }

  recognize(payload: RecognizePayload, onProgress?: (p: RecognizeProgress) => void): Promise<RecognizeResult> {
    return this.post<RecognizeResult>({ type: 'recognize', payload }, [payload.bitmap], onProgress)
  }

  /** 只检测，不分类；返回的 cells 全是 null */
  detect(payload: RecognizePayload, onProgress?: (p: RecognizeProgress) => void): Promise<RecognizeResult> {
    return this.post<RecognizeResult>({ type: 'detect', payload }, [payload.bitmap], onProgress)
  }

  /** 只给已有框算嵌入与候选，不重新检测 */
  classify(payload: ClassifyPayload, onProgress?: (p: RecognizeProgress) => void): Promise<RecognizeResult> {
    return this.post<RecognizeResult>({ type: 'classify', payload }, [payload.bitmap], onProgress)
  }

  cancel(): void {
    for (const waiter of this.pending.values()) waiter.reject(new Error('已取消'))
    this.pending.clear()
    this.progress.clear()
    this.worker?.terminate()
    this.worker = null
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.pending.clear()
    this.progress.clear()
  }
}
