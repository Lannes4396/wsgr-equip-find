import { describe, expect, it } from 'vitest'
import { fitTransform, imageToScreen, screenToImage, type ViewTransform } from '../src/platform/view'

const at = (scale: number, x = 0, y = 0): ViewTransform => ({ scale, x, y })

const canvasWith = (width: number, css: number): HTMLCanvasElement =>
  ({ width, getBoundingClientRect: () => ({ width: css, height: 0 }) }) as unknown as HTMLCanvasElement

describe('fitTransform', () => {
  it('倍率为 CSS 尺寸与画布像素尺寸之比', () => {
    expect(fitTransform(canvasWith(965, 386))).toEqual({ scale: 0.4, x: 0, y: 0 })
  })

  it('画布无像素宽度时退回一倍', () => {
    expect(fitTransform(canvasWith(0, 386))).toEqual({ scale: 1, x: 0, y: 0 })
  })

  it('换算与反向换算互逆', () => {
    const t = fitTransform(canvasWith(965, 386))
    const p = screenToImage(t, 100, 60)
    expect(p).toEqual({ x: 250, y: 150 })
    expect(imageToScreen(t, p.x, p.y)).toEqual({ x: 100, y: 60 })
  })
})

describe('screenToImage', () => {
  it('无缩放时屏幕坐标即图像坐标', () => {
    expect(screenToImage(at(1), 30, 40)).toEqual({ x: 30, y: 40 })
  })

  it('放大两倍时图像坐标减半', () => {
    expect(screenToImage(at(2), 30, 40)).toEqual({ x: 15, y: 20 })
  })

  it('先减偏移再除倍率', () => {
    expect(screenToImage(at(2, 10, 20), 30, 60)).toEqual({ x: 10, y: 20 })
  })
})

describe('imageToScreen', () => {
  it('与反向换算互逆', () => {
    const t = at(0.5, -40, 12)
    const s = imageToScreen(t, 130, 70)
    expect(screenToImage(t, s.x, s.y)).toEqual({ x: 130, y: 70 })
  })

  it('缩小后偏移生效', () => {
    expect(imageToScreen(at(0.5, 4, 6), 100, 200)).toEqual({ x: 54, y: 106 })
  })
})
