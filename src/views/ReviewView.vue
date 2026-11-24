<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { hitTest, resizeBox, type Corner } from '@/core/edit'
import { buildTestset, cropRect, stemOf } from '@/core/export/package'
import { packZip } from '@/core/export/testset'
import type { Box } from '@/core/types'
import { canvasCrops } from '@/platform/canvas'
import { toImagePoint } from '@/platform/view'
import { useModelStore } from '@/stores/model'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const model = useModelStore()
const problems = ref<string[]>([])
const view = ref<HTMLCanvasElement | null>(null)
const selected = ref<number | null>(null)
const mode = ref<'draw' | 'region'>('draw')
const thumbs = new Map<number, HTMLCanvasElement>()

let bitmap: ImageBitmap | null = null
let drag: { id: number; corner: Corner; start: { x: number; y: number }; origin: Box } | null = null
let pending: { x0: number; y0: number; x1: number; y1: number } | null = null

const rowOfIndex = computed(() => new Map(model.equip.map((e) => [e.index, e.row])))

const classNames = computed(() => {
  const names = model.manifest?.detect?.names
  if (!names) return ['装备格', '非装备格', '容器']
  return Object.keys(names)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => names[k])
})
const classCount = computed(() => classNames.value.length)

const W = computed(() => session.width || 1)
const H = computed(() => session.height || 1)

const COLORS = ['#1e88e5', '#78909c', '#fb8c00']

function setThumb(el: unknown, id: number) {
  if (el instanceof HTMLCanvasElement) thumbs.set(id, el)
}

function cropOf(box: Box) {
  if (!bitmap) return null
  return cropRect(box, bitmap.width, bitmap.height)
}

function drawThumbs() {
  if (!bitmap) return
  for (const item of session.boxes) {
    const el = thumbs.get(item.id)
    const r = cropOf(item.box)
    if (!el || !r) {
      if (el) el.width = el.height = 1
      continue
    }
    const scale = 64 / Math.max(r.w, r.h)
    el.width = Math.max(1, Math.round(r.w * scale))
    el.height = Math.max(1, Math.round(r.h * scale))
    const g = el.getContext('2d')
    if (g) g.drawImage(bitmap, r.x0, r.y0, r.w, r.h, 0, 0, el.width, el.height)
  }
}

function draw() {
  const el = view.value
  if (!el || !bitmap) return
  el.width = bitmap.width
  el.height = bitmap.height
  const g = el.getContext('2d')
  if (!g) return
  g.drawImage(bitmap, 0, 0)
  const line = Math.max(2, bitmap.width / 500)
  g.font = `${Math.max(12, bitmap.width / 90)}px sans-serif`
  g.textBaseline = 'top'

  session.boxes.forEach((item, i) => {
    const b = item.box
    const sel = item.id === selected.value
    const color = sel ? '#e53935' : COLORS[item.box.cls] ?? '#1e88e5'
    g.strokeStyle = color
    g.lineWidth = sel ? line * 1.6 : line
    g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
    g.fillStyle = color
    g.fillText(`${i + 1}`, b.x0 + line, b.y0 + line)
    if (sel) {
      for (const [x, y] of [
        [b.x0, b.y0],
        [b.x1, b.y0],
        [b.x0, b.y1],
        [b.x1, b.y1],
      ]) {
        g.fillRect(x - line * 1.5, y - line * 1.5, line * 3, line * 3)
      }
    }
  })

  if (pending) {
    g.strokeStyle = '#43a047'
    g.setLineDash([line * 4, line * 3])
    g.strokeRect(pending.x0, pending.y0, pending.x1 - pending.x0, pending.y1 - pending.y0)
    g.setLineDash([])
  }
}

function cornerAt(b: Box, x: number, y: number, pad: number): Corner {
  const near = (v: number, t: number) => Math.abs(v - t) <= pad
  if (near(x, b.x0) && near(y, b.y0)) return 'nw'
  if (near(x, b.x1) && near(y, b.y0)) return 'ne'
  if (near(x, b.x0) && near(y, b.y1)) return 'sw'
  if (near(x, b.x1) && near(y, b.y1)) return 'se'
  return 'move'
}

function onDown(ev: MouseEvent) {
  if (!bitmap || !view.value) return
  const p = toImagePoint(view.value, ev)
  if (mode.value === 'region') {
    selected.value = null
    pending = { x0: p.x, y0: p.y, x1: p.x, y1: p.y }
    ev.preventDefault()
    return
  }
  const hit = hitTest(session.boxes, p.x, p.y, 4)
  if (hit) {
    selected.value = hit.id
    const corner = ev.shiftKey ? 'move' : cornerAt(hit.box, p.x, p.y, 10 / p.scale)
    drag = { id: hit.id, corner, start: { x: p.x, y: p.y }, origin: { ...hit.box } }
  } else {
    selected.value = null
    pending = { x0: p.x, y0: p.y, x1: p.x, y1: p.y }
  }
  ev.preventDefault()
}

function onMove(ev: MouseEvent) {
  if (!view.value) return
  const p = toImagePoint(view.value, ev)
  if (pending) {
    pending = {
      x0: Math.min(pending.x0, p.x),
      y0: Math.min(pending.y0, p.y),
      x1: Math.max(pending.x0, p.x),
      y1: Math.max(pending.y0, p.y),
    }
    return
  }
  if (!drag) return
  const dx = p.x - drag.start.x
  const dy = p.y - drag.start.y
  session.setBox(drag.id, resizeBox(drag.origin, drag.corner, dx, dy, W.value, H.value))
}

function onUp() {
  if (pending) {
    const r = pending
    pending = null
    if (r.x1 - r.x0 >= 6 && r.y1 - r.y0 >= 6) {
      if (mode.value === 'region') void session.rerun({ ...r, score: 0, cls: 0 })
      else selected.value = session.addBox({ ...r, score: 0, cls: 0 })
    }
    draw()
  }
  drag = null
}

async function reloadBitmap() {
  if (!session.file) return
  bitmap?.close()
  bitmap = await createImageBitmap(session.file)
  draw()
  drawThumbs()
}

watch(() => session.file, reloadBitmap, { immediate: true })
watch(
  () => session.boxes,
  () => {
    draw()
    drawThumbs()
  },
  { deep: true },
)
watch(view, () => draw())
window.addEventListener('mouseup', onUp)
onBeforeUnmount(() => window.removeEventListener('mouseup', onUp))

function onCoord(id: number, key: 'x0' | 'y0' | 'w' | 'h', ev: Event) {
  const v = Number((ev.target as HTMLInputElement).value)
  if (!Number.isFinite(v)) return
  const item = session.boxes.find((b) => b.id === id)
  if (!item) return
  const b = item.box
  if (key === 'x0') session.setBox(id, { x0: v, x1: Math.max(v + 4, b.x1) })
  if (key === 'y0') session.setBox(id, { y0: v, y1: Math.max(v + 4, b.y1) })
  if (key === 'w') session.setBox(id, { x1: b.x0 + Math.max(4, v) })
  if (key === 'h') session.setBox(id, { y1: b.y0 + Math.max(4, v) })
}

function onClass(id: number, ev: Event) {
  const cls = Number((ev.target as HTMLSelectElement).value)
  if (Number.isInteger(cls)) session.setCls(id, cls)
}

function onPick(id: number, ev: Event) {
  const m = (ev.target as HTMLInputElement).value.match(/\[(\d+)\]$/)
  if (m) session.setEquip(id, Number(m[1]))
}

async function exportZip() {
  problems.value = []
  if (!session.file || !bitmap) return
  const { files, problems: errs } = await buildTestset({
    pageFile: session.file.name,
    width: session.width,
    height: session.height,
    boxes: session.boxes,
    pageBytes: new Uint8Array(await session.file.arrayBuffer()),
    crops: canvasCrops(bitmap),
    library: {
      path: 'equip.json',
      sha: model.manifest?.files.equip.sha256.slice(0, 12) ?? '',
      classes: model.equip.length,
    },
    rowOfIndex: rowOfIndex.value,
    classes: classCount.value,
  })
  if (errs.length) {
    problems.value = errs
    return
  }

  const zip = await packZip(files)
  const url = URL.createObjectURL(zip)
  const a = document.createElement('a')
  a.href = url
  a.download = `${stemOf(session.file.name)}.zip`
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <section class="review">
    <h1>复核</h1>
    <p v-if="!session.active" class="hint">先到「识别」页上传一张截图。</p>

    <template v-else>
      <div class="bar">
        <button :class="{ on: mode === 'draw' }" @click="mode = 'draw'">画框</button>
        <button :class="{ on: mode === 'region' }" @click="mode = 'region'">选区重检</button>
        <button @click="exportZip">导出测试集</button>
        <span v-if="session.running" class="hint">识别中…</span>
        <span class="hint">
          {{
            mode === 'region'
              ? '拖出区域后重新检测：中心落在区域内的旧框被替换，其余保留'
              : '图上拖空白画新框，拖框移动，拖角点改大小（Shift 只移动）'
          }}
          · {{ session.boxes.length }} 框
        </span>
      </div>

      <ul v-if="session.error" class="problems">
        <li>{{ session.error }}</li>
      </ul>
      <ul v-if="problems.length" class="problems">
        <li v-for="p in problems" :key="p">{{ p }}</li>
      </ul>

      <div class="layout">
        <canvas ref="view" class="stage" @mousedown="onDown" @mousemove="onMove" />

        <table class="cells">
          <thead>
            <tr>
              <th>#</th>
              <th>类别</th>
              <th>格子</th>
              <th>装备</th>
              <th>x / y / w / h</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(item, i) in session.boxes"
              :key="item.id"
              :class="{ sel: item.id === selected }"
              @click="selected = item.id"
            >
              <td>{{ i + 1 }}</td>
              <td>
                <select :value="item.box.cls" @change="onClass(item.id, $event)">
                  <option v-for="(name, ci) in classNames" :key="ci" :value="ci">{{ name }}</option>
                </select>
              </td>
              <td>
                <canvas v-if="item.box.cls === 0" :ref="(el) => setThumb(el, item.id)" class="thumb" />
              </td>
              <td>
                <template v-if="item.box.cls === 0">
                  <div v-if="item.cell" class="cands">
                    <button
                      v-for="c in item.cell.top5"
                      :key="c.index"
                      class="cand"
                      :class="{ on: c.index === item.cell.index }"
                      :title="c.name"
                      @click.stop="session.setEquip(item.id, c.index)"
                    >
                      {{ c.name }} <em>{{ c.score.toFixed(2) }}</em>
                    </button>
                  </div>
                  <input
                    :value="item.cell ? `${item.cell.name} [${item.cell.index}]` : ''"
                    list="equip-options"
                    class="picker"
                    placeholder="未指定"
                    @change="onPick(item.id, $event)"
                  />
                </template>
                <span v-else class="hint">—</span>
              </td>
              <td class="coords">
                <input type="number" :value="Math.round(item.box.x0)" @change="onCoord(item.id, 'x0', $event)" />
                <input type="number" :value="Math.round(item.box.y0)" @change="onCoord(item.id, 'y0', $event)" />
                <input type="number" :value="Math.round(item.box.x1 - item.box.x0)" @change="onCoord(item.id, 'w', $event)" />
                <input type="number" :value="Math.round(item.box.y1 - item.box.y0)" @change="onCoord(item.id, 'h', $event)" />
              </td>
              <td><button class="del" @click.stop="session.removeBox(item.id)">删除</button></td>
            </tr>
          </tbody>
        </table>
      </div>

      <datalist id="equip-options">
        <option v-for="e in model.equip" :key="e.index" :value="`${e.name} [${e.index}]`" />
      </datalist>
    </template>
  </section>
</template>

<style scoped>
.review {
  padding: 0 16px 24px;
}
.bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 12px 0;
}
.bar button.on {
  background: #1e88e5;
  color: #fff;
  border-color: #1e88e5;
}
.layout {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}
.stage {
  flex: 0 0 50%;
  max-width: 50%;
  border: 1px solid #ddd;
  cursor: crosshair;
}
.cells {
  border-collapse: collapse;
  font-size: 13px;
  flex: 1;
}
.cells th,
.cells td {
  border-bottom: 1px solid #eee;
  padding: 4px 8px;
  text-align: left;
  vertical-align: middle;
}
.cells tr.sel {
  background: #fff3f2;
}
.thumb {
  display: block;
  border: 1px solid #ddd;
  image-rendering: pixelated;
}
.cands {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-width: 380px;
}
.cand {
  font-size: 12px;
  padding: 2px 6px;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cand.on {
  background: #1e88e5;
  color: #fff;
  border-color: #1e88e5;
}
.cand em {
  font-style: normal;
  opacity: 0.7;
}
.picker {
  width: 200px;
  padding: 3px 6px;
  margin-top: 4px;
}
.coords input {
  width: 56px;
  padding: 2px 4px;
  margin-right: 4px;
}
.del {
  color: #b3261e;
}
.hint {
  color: #666;
  font-size: 13px;
}
.problems {
  color: #b3261e;
  font-size: 13px;
}
</style>
