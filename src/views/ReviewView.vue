<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowLeft,
  Check,
  Download,
  ImagePlus,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  ScanSearch,
  Search,
  SquareDashed,
  Trash2,
  Undo2,
  X,
} from 'lucide-vue-next'
import CropThumb from '@/components/CropThumb.vue'
import ImageStage from '@/components/ImageStage.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Kbd from '@/components/ui/Kbd.vue'
import Segmented from '@/components/ui/Segmented.vue'
import Tip from '@/components/ui/Tip.vue'
import { useExport } from '@/composables/export'
import { usePageBitmap } from '@/composables/pageBitmap'
import { useToast } from '@/lib/toast'
import type { Box } from '@/core/types'
import { useModelStore } from '@/stores/model'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const model = useModelStore()
const toast = useToast()
const router = useRouter()

const bitmap = usePageBitmap(computed(() => session.file))
const { problems, exporting, classNames, exportZip } = useExport(bitmap)

const stage = ref<InstanceType<typeof ImageStage> | null>(null)
const input = ref<HTMLInputElement | null>(null)
const mode = ref<string>('select')
const zoom = ref(1)
const cursor = ref<{ x: number; y: number } | null>(null)
const query = ref('')

const COLORS = ['#7cc4ff', '#93a0b4', '#c1a0ff']
const MODES = [
  { value: 'select', label: '选择' },
  { value: 'draw', label: '画框' },
  { value: 'region', label: '选区重检' },
]

const sel = computed(() => session.boxes.find((b) => b.id === session.selected) ?? null)
const stageMode = computed(() => (mode.value === 'select' ? 'view' : (mode.value as 'draw' | 'region')))
const named = computed(() => session.boxes.filter((b) => b.box.cls === 0 && b.cell).length)
const equipCount = computed(() => session.boxes.filter((b) => b.box.cls === 0).length)

const found = computed(() => {
  const q = query.value.trim()
  if (!q) return []
  return model.equip.filter((e) => e.name.includes(q)).slice(0, 8)
})

function num(v: number): string {
  return String(Math.round(v))
}

function patch(key: keyof Box, value: number | string): void {
  if (value === '' || Number.isNaN(Number(value))) return
  const b = sel.value?.box
  if (!b) return
  const v = Math.round(Number(value))
  const next: Partial<Box> = {}
  if (key === 'x0') next.x0 = Math.min(v, b.x1 - 4)
  else if (key === 'y0') next.y0 = Math.min(v, b.y1 - 4)
  else if (key === 'x1') next.x1 = Math.max(v, b.x0 + 4)
  else if (key === 'y1') next.y1 = Math.max(v, b.y0 + 4)
  session.setBox(sel.value!.id, next)
}

function setSize(axis: 'w' | 'h', value: number | string): void {
  const b = sel.value?.box
  if (!b || value === '' || Number.isNaN(Number(value))) return
  const v = Math.max(4, Math.round(Number(value)))
  session.setBox(sel.value!.id, axis === 'w' ? { x1: b.x0 + v } : { y1: b.y0 + v })
}

async function pick(files: FileList | null): Promise<void> {
  if (!files?.length) return
  for (const file of [...files]) {
    if (!file.type.startsWith('image/')) continue
    await session.run(file)
    if (session.error) {
      toast.error(session.error)
      return
    }
  }
  toast.ok('识别完成')
}

async function onRegion(rect: Box): Promise<void> {
  mode.value = 'select'
  await session.run(session.file!, rect)
  if (session.error) toast.error(session.error)
}

function onDraw(box: Box): void {
  const id = session.addBox(box)
  session.selected = id
}

function removeSelected(): void {
  if (session.selected !== null) session.removeBox(session.selected)
}

function onKey(ev: KeyboardEvent): void {
  const el = ev.target as HTMLElement | null
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
  const mod = ev.ctrlKey || ev.metaKey
  if (mod && ev.key.toLowerCase() === 'z') {
    ev.preventDefault()
    ev.shiftKey ? session.redo() : session.undo()
  } else if (mod && ev.key.toLowerCase() === 'y') {
    ev.preventDefault()
    session.redo()
  } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && session.selected !== null) {
    ev.preventDefault()
    removeSelected()
  } else if (ev.key === 'Escape') {
    session.selected = null
    mode.value = 'select'
  } else if (ev.key === 'v' || ev.key === 'd' || ev.key === 'r') {
    mode.value = ev.key === 'v' ? 'select' : ev.key === 'd' ? 'draw' : 'region'
  }
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div v-if="!session.pages.length" class="grid h-full place-items-center p-8">
    <div class="max-w-110 text-center">
      <div class="mx-auto grid size-14 place-items-center rounded-2xl border border-line bg-panel">
        <SquareDashed class="size-6 text-fg-2" />
      </div>
      <h2 class="mt-5 text-[18px] font-semibold tracking-tight">还没有可复核的图片</h2>
      <p class="mt-2 text-[13px] leading-relaxed text-fg-3">
        先到识别页上传截图，或直接在这里添加。复核页可以修正类别、框位置与装备匹配。
      </p>
      <div class="mt-6 flex items-center justify-center gap-2">
        <Button @click="input?.click()"><ImagePlus />添加图片</Button>
        <Button variant="ghost" @click="router.push('/')">去识别页<ArrowLeft /></Button>
      </div>
    </div>
  </div>

  <div v-else class="grid h-full grid-cols-[60px_minmax(0,1fr)_336px]">
    <input ref="input" type="file" accept="image/*" multiple class="hidden" @change="pick(($event.target as HTMLInputElement).files)" />

    <div class="flex min-h-0 flex-col items-center gap-2 border-r border-line bg-panel/30 py-3">
      <Tip v-for="page in session.pages" :key="page.id" :text="page.file.name">
        <button
          class="relative grid size-9 place-items-center rounded-lg border text-[12px] transition-colors"
          :class="
            page.id === session.activeId
              ? 'border-accent/40 bg-accent/10 text-fg'
              : 'border-line bg-panel text-fg-3 hover:border-line-2 hover:text-fg-2'
          "
          @click="session.activeId = page.id"
        >
          {{ page.boxes.length }}
          <span v-if="page.id === session.activeId" class="absolute inset-y-1.5 -left-px w-0.5 rounded-full bg-accent" />
        </button>
      </Tip>
      <Tip text="添加图片">
        <button class="grid size-9 place-items-center rounded-lg border border-dashed border-line-2 text-fg-3 transition-colors hover:border-accent/50 hover:text-accent" @click="input?.click()">
          <Plus class="size-4" />
        </button>
      </Tip>
    </div>

    <div class="flex min-w-0 flex-col">
      <div class="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
        <Segmented v-model="mode" :options="MODES" />
        <span class="mx-1 h-4 w-px bg-line" />
        <Tip text="撤销 (Ctrl Z)">
          <Button variant="ghost" size="icon-sm" :disabled="!session.canUndo" @click="session.undo()"><Undo2 /></Button>
        </Tip>
        <Tip text="重做 (Ctrl Y)">
          <Button variant="ghost" size="icon-sm" :disabled="!session.canRedo" @click="session.redo()"><Redo2 /></Button>
        </Tip>
        <Tip text="删除选中框 (Del)">
          <Button variant="ghost" size="icon-sm" :disabled="session.selected === null" @click="removeSelected"><Trash2 /></Button>
        </Tip>

        <div class="ml-auto flex items-center gap-1 rounded-lg border border-line bg-panel p-0.5">
          <Tip text="适应窗口">
            <Button variant="ghost" size="icon-xs" @click="stage?.fit()"><Maximize /></Button>
          </Tip>
          <Tip text="缩小">
            <Button variant="ghost" size="icon-xs" @click="stage?.zoomOut()"><Minus /></Button>
          </Tip>
          <span class="w-10 text-center font-mono text-[11px] text-fg-3">{{ Math.round(zoom * 100) }}%</span>
          <Tip text="放大">
            <Button variant="ghost" size="icon-xs" @click="stage?.zoomIn()"><Plus /></Button>
          </Tip>
        </div>
      </div>

      <div class="relative min-h-0 flex-1">
        <ImageStage
          ref="stage"
          v-model:selected="session.selected"
          :bitmap="bitmap"
          :boxes="session.boxes"
          :colors="COLORS"
          :mode="stageMode"
          @commit="session.snapshot()"
          @move="(id, box) => session.setBox(id, box)"
          @draw="onDraw"
          @region="onRegion"
          @cursor="cursor = $event"
          @zoom="zoom = $event"
        />

        <div v-if="session.running" class="absolute inset-0 grid place-items-center bg-bg/50 backdrop-blur-[2px]">
          <div class="flex items-center gap-3 rounded-xl border border-line bg-panel/95 px-4 py-3 shadow-2xl shadow-black/50">
            <span class="size-4 animate-spin rounded-full border-2 border-line-2 border-t-accent" />
            <span class="text-[13px] text-fg-2">重检中…</span>
          </div>
        </div>

        <div class="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 border-t border-line/60 bg-panel/70 px-3 py-1.5 text-[11px] text-fg-3 backdrop-blur">
          <span class="flex items-center gap-3">
            <span class="font-mono">{{ session.width }}×{{ session.height }}</span>
            <span v-if="cursor" class="font-mono">{{ cursor.x }}, {{ cursor.y }}</span>
            <span>{{ session.boxes.length }} 个框 · {{ named }}/{{ equipCount }} 已匹配</span>
          </span>
          <span class="flex items-center gap-2">
            <Kbd keys="V" /> 选择
            <Kbd keys="D" /> 画框
            <Kbd keys="R" /> 重检
            <Kbd keys="Del" /> 删除
          </span>
        </div>
      </div>
    </div>

    <aside class="flex min-h-0 flex-col border-l border-line bg-panel/40">
      <div class="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
        <span class="text-[12px] font-medium tracking-[0.08em] text-fg-3">属性</span>
        <Badge v-if="sel" variant="accent">#{{ session.boxes.findIndex((b) => b.id === sel!.id) + 1 }}</Badge>
        <Button variant="ghost" size="icon-xs" class="ml-auto" :disabled="!sel" @click="removeSelected"><X /></Button>
      </div>

      <div v-if="!sel" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <MousePointer2 class="size-5 text-line-2" />
        <p class="text-[12.5px] leading-relaxed text-fg-3">选中一个框以编辑类别与装备<br />空白处拖拽可直接新建</p>
      </div>

      <template v-else>
        <div class="flex shrink-0 items-center gap-2.5 border-b border-line px-4 py-2.5">
          <CropThumb :bitmap="bitmap" :box="sel.box" :height="30" class="shrink-0" />
          <span class="min-w-0 flex-1 truncate text-[12.5px]" :class="sel.cell ? 'text-fg' : 'text-fg-3'">
            {{ sel.box.cls === 0 ? (sel.cell?.name ?? '未匹配装备') : classNames[sel.box.cls] }}
          </span>
        </div>
        <div class="shrink-0 space-y-3 border-b border-line px-4 py-3">
          <div class="flex items-center gap-2">
            <span class="w-9 shrink-0 text-[12px] text-fg-3">类别</span>
            <div class="flex min-w-0 flex-1 gap-1">
              <button
                v-for="(name, cls) in classNames"
                :key="cls"
                class="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-[12px] transition-colors"
                :class="
                  sel.box.cls === cls
                    ? 'border-line-2 bg-panel-2 text-fg'
                    : 'border-line text-fg-3 hover:border-line-2 hover:text-fg-2'
                "
                @click="session.setCls(sel.id, cls)"
              >
                <span class="size-1.5 shrink-0 rounded-full" :style="{ background: COLORS[cls] }" />
                <span class="truncate">{{ name }}</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <label class="flex items-center gap-2 text-[11.5px] text-fg-3">
              <span class="w-3">X</span>
              <Input mono type="number" :model-value="num(sel.box.x0)" @focus="session.snapshot()" @update:model-value="patch('x0', $event)" />
            </label>
            <label class="flex items-center gap-2 text-[11.5px] text-fg-3">
              <span class="w-3">Y</span>
              <Input mono type="number" :model-value="num(sel.box.y0)" @focus="session.snapshot()" @update:model-value="patch('y0', $event)" />
            </label>
            <label class="flex items-center gap-2 text-[11.5px] text-fg-3">
              <span class="w-3">W</span>
              <Input mono type="number" :model-value="num(sel.box.x1 - sel.box.x0)" @focus="session.snapshot()" @update:model-value="setSize('w', $event)" />
            </label>
            <label class="flex items-center gap-2 text-[11.5px] text-fg-3">
              <span class="w-3">H</span>
              <Input mono type="number" :model-value="num(sel.box.y1 - sel.box.y0)" @focus="session.snapshot()" @update:model-value="setSize('h', $event)" />
            </label>
          </div>
          <p class="font-mono text-[11px] text-fg-3">得分 {{ sel.box.score.toFixed(3) }}</p>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto">
          <template v-if="sel.box.cls === 0">
            <div class="flex items-center justify-between px-4 pt-3">
              <span class="text-[12px] font-medium tracking-[0.08em] text-fg-3">候选</span>
              <span v-if="sel.cell" class="font-mono text-[11px] text-fg-3">{{ (sel.cell.score * 100).toFixed(1) }}%</span>
            </div>

            <div v-if="sel.cell" class="mt-1.5 space-y-0.5 px-2">
              <button
                v-for="cand in sel.cell.top5"
                :key="cand.index"
                class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-panel-2/70"
                :class="cand.index === sel.cell.index && 'bg-panel-2/80'"
                @click="session.setEquip(sel!.id, cand.index)"
              >
                <span class="w-4 shrink-0 text-fg-3">
                  <Check v-if="cand.index === sel.cell.index" class="size-3.5 text-ok" />
                </span>
                <span class="min-w-0 flex-1 truncate text-[12.5px]" :class="cand.index === sel.cell.index ? 'text-fg' : 'text-fg-2'">{{ cand.name }}</span>
                <span class="shrink-0 font-mono text-[11px] text-fg-3">{{ cand.score.toFixed(3) }}</span>
              </button>
            </div>
            <p v-else class="px-4 py-3 text-[12px] leading-relaxed text-fg-3">这个框没有分类结果，从下方搜索指定装备。</p>

            <div class="sticky top-0 mt-3 border-y border-line bg-panel/70 px-4 py-2 backdrop-blur">
              <div class="relative">
                <Search class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
                <Input v-model="query" placeholder="搜索装备名称" class="pl-8" />
              </div>
              <div v-if="found.length" class="mt-1 -mx-1">
                <button
                  v-for="equip in found"
                  :key="equip.index"
                  class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] text-fg-2 transition-colors hover:bg-panel-2/70 hover:text-fg"
                  @click="session.setEquip(sel!.id, equip.index); query = ''"
                >
                  <span class="truncate">{{ equip.name }}</span>
                </button>
              </div>
              <p v-else-if="query.trim()" class="mt-1.5 px-1 text-[12px] text-fg-3">没有匹配的装备</p>
            </div>
          </template>
          <p v-else class="px-4 py-4 text-[12px] leading-relaxed text-fg-3">
            非装备格与容器不参与装备匹配，导出时只写检测标注。
          </p>
        </div>
      </template>

      <div class="shrink-0 border-t border-line p-3">
        <div v-if="problems.length" class="mb-2 rounded-lg border border-danger/30 bg-danger/8 p-2">
          <p class="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-danger">
            <ScanSearch class="size-3.5" />自检未通过
          </p>
          <ul class="max-h-24 space-y-0.5 overflow-y-auto text-[11.5px] leading-relaxed text-danger/85">
            <li v-for="(p, i) in problems" :key="i">{{ p }}</li>
          </ul>
        </div>
        <Button variant="default" class="w-full" :disabled="exporting || session.running" @click="exportZip">
          <Download />{{ exporting ? '正在打包…' : '导出测试集' }}
        </Button>
        <p class="mt-2 text-center text-[11px] text-fg-3">
          {{ session.boxes.length }} 框 · {{ equipCount }} 装备格 · 导出为 zip
        </p>
      </div>
    </aside>
  </div>
</template>
