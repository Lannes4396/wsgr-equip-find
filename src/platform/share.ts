import type { Box } from '@/core/types'

export interface ShareRow {
  box: Box
  name: string
  /** 号位序号，从 0 起；同一号位的条目在清单里排成一节。 */
  slot: number
}

export type ShareItem = { row: ShareRow; index: number; section: boolean }

export interface ShareLayout {
  cols: number
  columns: ShareItem[][]
  height: number
}

const IMAGE_MAX_W = 1040
const IMAGE_MAX_H = 1240
const PANEL_W = 392
const PANEL_MAX_W = 720
const PAD = 28
const HEADER_H = 96
const FOOTER_H = 54
const ROW_H = 30
const SECTION_H = 26
const NAME_FONT = "14px 'Segoe UI', system-ui, sans-serif"

/** 清单区宽度：按最长的装备名撑开，避免两列时名字被截断。 */
export function panelWidthFor(names: string[], cols: number, measure: (text: string) => number): number {
  const longest = names.reduce((max, name) => Math.max(max, measure(name)), 0)
  const needed = Math.ceil((longest + 26) * cols + 26)
  return Math.min(PANEL_MAX_W, Math.max(PANEL_W, needed))
}

/** 清单排布：条数多时分两列，两列条数尽量相等；多个号位时每节先写一行「N 号位」。 */
export function shareLayout(rows: ShareRow[]): ShareLayout {
  const cols = rows.length > 22 ? 2 : 1
  const multiSlot = new Set(rows.map((row) => row.slot)).size > 1
  const items: ShareItem[] = rows.map((row, index) => ({
    row,
    index,
    section: multiSlot && (index === 0 || rows[index - 1].slot !== row.slot),
  }))

  const columns: ShareItem[][] = Array.from({ length: cols }, () => [])
  const perCol = Math.ceil(items.length / cols)
  items.forEach((item, i) => {
    const column = columns[Math.floor(i / perCol)]
    if (!column.length) item.section = multiSlot
    column.push(item)
  })

  const height = columns.length
    ? Math.max(...columns.map((col) => col.reduce((h, item) => h + ROW_H + (item.section ? SECTION_H : 0), 0)))
    : 0
  return { cols, columns, height }
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}

function ellipsis(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text
  let s = text
  while (s.length > 1 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1)
  return `${s}…`
}

function drawRow(g: CanvasRenderingContext2D, x: number, y: number, index: number, name: string, colW: number): void {
  g.fillStyle = '#eff4ff'
  g.beginPath()
  g.arc(x + 8, y + 8, 8, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#2563eb'
  g.font = "600 10px 'Segoe UI', system-ui, sans-serif"
  g.textBaseline = 'middle'
  g.fillText(String(index + 1), x + 8 - g.measureText(String(index + 1)).width / 2, y + 8.5)

  g.fillStyle = '#1e293b'
  g.font = NAME_FONT
  g.fillText(ellipsis(g, name, colW - 26), x + 22, y + 9)
}

/** 原图 + 编号框 + 名称清单，输出一张可直接发出去的 PNG。 */
export async function renderShare(bitmap: ImageBitmap, rows: ShareRow[]): Promise<Blob> {
  const scale = Math.min(1, IMAGE_MAX_W / bitmap.width, IMAGE_MAX_H / bitmap.height)
  const imgW = Math.round(bitmap.width * scale)
  const imgH = Math.round(bitmap.height * scale)
  const layout = shareLayout(rows)

  const canvas = document.createElement('canvas')
  const probe = canvas.getContext('2d')
  if (!probe) throw new Error('无法创建画布')
  probe.font = NAME_FONT
  const panelW = panelWidthFor(
    rows.map((row) => row.name),
    layout.cols,
    (text) => probe.measureText(text).width,
  )

  const height = Math.max(imgH + PAD * 2, HEADER_H + layout.height + FOOTER_H + PAD)
  const width = imgW + panelW + PAD * 2

  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')
  if (!g) throw new Error('无法创建画布')

  g.fillStyle = '#f4f6fa'
  g.fillRect(0, 0, width, height)

  g.save()
  g.translate(PAD, PAD)
  g.shadowColor = 'rgba(15, 23, 42, 0.14)'
  g.shadowBlur = 18
  g.shadowOffsetY = 6
  g.fillStyle = '#ffffff'
  roundRect(g, 0, 0, imgW, imgH, 14)
  g.fill()
  g.restore()

  g.save()
  g.translate(PAD, PAD)
  roundRect(g, 0, 0, imgW, imgH, 14)
  g.clip()
  g.imageSmoothingQuality = 'high'
  g.drawImage(bitmap, 0, 0, imgW, imgH)

  const s = Math.max(0.55, Math.min(1.4, imgW / 900))
  rows.forEach((row, i) => {
    const b = row.box
    const x = b.x0 * scale
    const y = b.y0 * scale
    const w = (b.x1 - b.x0) * scale
    const h = (b.y1 - b.y0) * scale
    g.lineWidth = 2 * s
    g.strokeStyle = '#2563eb'
    g.strokeRect(x, y, w, h)

    const label = String(i + 1)
    g.font = `600 ${12 * s}px 'Segoe UI', system-ui, sans-serif`
    const tw = g.measureText(label).width + 10 * s
    const th = 17 * s
    const lx = x
    const ly = Math.max(0, y - th - 2 * s)
    g.fillStyle = '#2563eb'
    roundRect(g, lx, ly, tw, th, 4 * s)
    g.fill()
    g.fillStyle = '#ffffff'
    g.textBaseline = 'middle'
    g.fillText(label, lx + 5 * s, ly + th / 2 + 0.5 * s)
  })
  g.restore()

  const px = PAD + imgW + 26
  g.fillStyle = '#0f172a'
  g.font = "600 20px 'Segoe UI', system-ui, sans-serif"
  g.textBaseline = 'alphabetic'
  g.fillText('装备识别清单', px, PAD + 26)

  g.fillStyle = '#5f6b7a'
  g.font = "13px 'Segoe UI', system-ui, sans-serif"
  g.fillText(`共 ${rows.length} 件装备`, px, PAD + 48)

  const colW = (panelW - 26) / layout.cols
  layout.columns.forEach((column, col) => {
    let cursor = PAD + 76
    const x = px + col * colW
    for (const item of column) {
      if (item.section) {
        g.fillStyle = '#5f6b7a'
        g.font = "600 12px 'Segoe UI', system-ui, sans-serif"
        g.textBaseline = 'alphabetic'
        g.fillText(`${item.row.slot + 1} 号位`, x, cursor + 12)
        cursor += SECTION_H
      }
      drawRow(g, x, cursor, item.index, item.row.name, colW)
      cursor += ROW_H
    }
  })

  const host =
    typeof location === 'undefined' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '' : location.host
  g.fillStyle = '#5f6b7a'
  g.font = "11.5px 'Segoe UI', system-ui, sans-serif"
  g.fillText(host ? `${host} · 本地识别，图片未上传` : '本地识别，图片未上传', px, height - PAD - 4)

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('导出图片失败'))), 'image/png')
  })
}
