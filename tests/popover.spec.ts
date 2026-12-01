import { describe, expect, it } from 'vitest'
import { placePopover } from '@/core/popover'

const stage = { w: 900, h: 600 }
const box = { x: 400, y: 200, w: 80, h: 60 }

describe('placePopover', () => {
  it('第一排向上弹，贴框上沿', () => {
    expect(placePopover(box, stage, { h: 148 }, 560, true)).toEqual({ left: 160, top: 52, width: 560 })
  })

  it('第二排向下弹，贴框下沿', () => {
    expect(placePopover(box, stage, { h: 148 }, 560, false)).toEqual({ left: 160, top: 260, width: 560 })
  })

  it('上方放不下时夹在画布顶边', () => {
    expect(placePopover({ x: 400, y: 60, w: 80, h: 60 }, stage, { h: 148 }, 560, true)?.top).toBe(8)
  })

  it('下方放不下时夹在画布底边', () => {
    expect(placePopover({ x: 400, y: 500, w: 80, h: 60 }, stage, { h: 148 }, 560, false)?.top).toBe(444)
  })

  it('框靠左右边时把浮层夹在画布内', () => {
    expect(placePopover({ x: 850, y: 200, w: 60, h: 60 }, stage, { h: 148 })?.left).toBe(332)
    expect(placePopover({ x: 0, y: 200, w: 40, h: 60 }, stage, { h: 148 })?.left).toBe(8)
  })

  it('画布比浮层窄时跟着收', () => {
    expect(placePopover(box, { w: 400, h: 600 }, { h: 148 })?.width).toBe(384)
  })

  it('没量到高度时用估计值', () => {
    expect(placePopover(box, stage)?.top).toBe(260)
  })

  it('画布还没布局时不给位置', () => {
    expect(placePopover(box, { w: 0, h: 0 })).toBeNull()
  })
})