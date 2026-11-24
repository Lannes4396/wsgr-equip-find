<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const canvas = ref<HTMLCanvasElement | null>(null)

const stageText = computed(() => {
  if (session.stage === 'assets') return '加载模型…'
  if (session.stage === 'detect') return '检测与识别中…'
  return '处理中…'
})

const named = computed(() => session.boxes.filter((b) => b.box.cls === 0 && b.cell))

async function onFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  await session.run(file)
  await nextTick()
  draw()
}

function draw() {
  const el = canvas.value
  if (!el || !session.previewUrl || !session.width) return
  const img = new Image()
  img.onload = () => {
    el.width = session.width
    el.height = session.height
    const g = el.getContext('2d')
    if (!g) return
    g.drawImage(img, 0, 0)
    const line = Math.max(2, session.width / 500)
    g.lineWidth = line
    g.font = `${Math.max(12, session.width / 90)}px sans-serif`
    g.textBaseline = 'top'
    session.boxes.forEach((item, i) => {
      const b = item.box
      g.strokeStyle = b.cls === 2 ? '#fb8c00' : b.cls === 1 ? '#78909c' : '#1e88e5'
      g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)
      g.fillStyle = g.strokeStyle
      g.fillText(String(i + 1), b.x0 + line, b.y0 + line)
    })
  }
  img.src = session.previewUrl
}
</script>

<template>
  <section class="recognize">
    <h1>识别</h1>
    <input type="file" accept="image/*" @change="onFile" />
    <label class="num">
      置信度
      <input v-model.number="session.conf" type="number" min="0" max="1" step="0.05" />
    </label>
    <label class="num">
      IoU
      <input v-model.number="session.iou" type="number" min="0" max="1" step="0.05" />
    </label>
    <p v-if="session.running">{{ stageText }}</p>
    <p v-if="session.error" class="err">{{ session.error }}</p>

    <canvas v-show="session.width" ref="canvas" class="page" />

    <p v-if="session.width">
      {{ session.width }}×{{ session.height }}，{{ session.boxes.length }} 框
    </p>

    <table v-if="named.length" class="cells">
      <thead>
        <tr><th>#</th><th>装备</th><th>相似度</th></tr>
      </thead>
      <tbody>
        <tr v-for="item in named" :key="item.id">
          <td>{{ session.boxes.indexOf(item) + 1 }}</td>
          <td>{{ item.cell!.name }}</td>
          <td>{{ item.cell!.score.toFixed(3) }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.recognize {
  padding: 0 16px 24px;
}
.page {
  max-width: 100%;
  border: 1px solid #ddd;
  margin: 12px 0;
}
.cells {
  border-collapse: collapse;
  font-size: 13px;
}
.cells th,
.cells td {
  border-bottom: 1px solid #eee;
  padding: 4px 10px;
  text-align: left;
}
.err {
  color: #b3261e;
}
.num {
  margin-left: 16px;
  font-size: 13px;
}
.num input {
  width: 70px;
  margin-left: 4px;
}
</style>
