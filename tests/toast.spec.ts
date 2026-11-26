import { describe, expect, it, vi } from 'vitest'
import { useToast } from '../src/lib/toast'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('toast', () => {
  it('同一句话只留一条', async () => {
    const toast = useToast()
    toast.info('已隐藏这个框')
    toast.info('已隐藏这个框')
    expect(toast.items.value).toHaveLength(1)
    toast.dismiss(toast.items.value[0].id)
  })

  it('最多同时三条，先来的被挤掉', () => {
    const toast = useToast()
    toast.info('一')
    toast.info('二')
    toast.info('三')
    toast.info('四')
    expect(toast.items.value.map((t) => t.text)).toEqual(['二', '三', '四'])
    for (const t of [...toast.items.value]) toast.dismiss(t.id)
  })

  it('到点自动消失', async () => {
    vi.useFakeTimers()
    const toast = useToast()
    toast.info('一会儿就没了')
    expect(toast.items.value).toHaveLength(1)
    vi.advanceTimersByTime(3300)
    expect(toast.items.value).toHaveLength(0)
    vi.useRealTimers()
  })

  it('手动关闭立即消失', async () => {
    const toast = useToast()
    toast.error('点一下关掉')
    const id = toast.items.value[0].id
    toast.dismiss(id)
    expect(toast.items.value).toHaveLength(0)
    await wait(10)
  })
})
