<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import type { Grouped } from '@/core/ships'
import type { Slot } from '@/core/types'
import EquipIcon from './EquipIcon.vue'
import SlotRow from './SlotRow.vue'

const props = defineProps<{
  bitmap: ImageBitmap | null
  groups: Grouped
  shownIds: Set<string>
  selectedId: string | null
  selectedShip: { fleet: number; ship: number } | null
  openFor: string | null
  hoverId?: string | null
  emptyText?: string
}>()

const emit = defineEmits<{
  select: [string]
  selectShip: [fleet: number, ship: number]
  remove: [string]
  toggle: [string]
  pick: [string, number]
  browse: [string]
  closeDrop: []
  hover: [string | null]
}>()

const list = ref<HTMLElement | null>(null)
const expanded = ref(new Set<string>())

const keyOf = (fleet: number, ship: number) => `${fleet}-${ship}`

const fleets = computed(() =>
  props.groups.fleets
    .map((fleet) => ({
      fleet: fleet.fleet,
      ships: fleet.ships
        .map((ship) => ({
          ship: ship.ship,
          key: keyOf(ship.fleet, ship.ship),
          cells: ship.cells.filter((c) => props.shownIds.has(c.id)),
        }))
        .filter((ship) => ship.cells.length > 0),
    }))
    .filter((fleet) => fleet.ships.length > 0),
)

const loose = computed(() => props.groups.loose.filter((s) => props.shownIds.has(s.id)))

const count = computed(() => fleets.value.reduce((n, f) => n + f.ships.length, 0))

function number(slot: Slot): number | null {
  return props.groups.numbers.get(slot.id)?.index ?? null
}

function shipOf(id: string): string | null {
  const n = props.groups.numbers.get(id)
  return n ? keyOf(n.fleet, n.ship) : null
}

function toggle(key: string): void {
  const next = new Set(expanded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expanded.value = next
}

function reach(id: string | null): void {
  if (!id) return
  const key = shipOf(id)
  if (key && !expanded.value.has(key)) {
    expanded.value = new Set([...expanded.value, key])
  }
  void nextTick(() => {
    list.value?.querySelector(`[data-slot="${id}"]`)?.scrollIntoView({ block: 'nearest' })
  })
}

watch(
  () => props.selectedId,
  (id) => reach(id),
)

watch(
  () => props.selectedShip,
  (ship) => {
    if (!ship) return
    const key = shipKey(ship.fleet, ship.ship)
    if (!expanded.value.has(key)) expanded.value = new Set([...expanded.value, key])
  },
)

function shipKey(fleet: number, ship: number): string {
  return keyOf(fleet, ship)
}

defineExpose({ reach })
</script>

<template>
  <div ref="list" class="h-full overflow-y-auto overscroll-contain">
    <p v-if="!count && !loose.length" class="px-3 py-10 text-center text-[13px] leading-relaxed text-fg-3">
      {{ emptyText ?? '这一页没有识别出装备格' }}
    </p>

    <section v-for="fleet in fleets" :key="fleet.fleet" class="border-b border-line last:border-0">
      <h2 class="sticky top-0 z-1 bg-panel px-3 pt-3 pb-1.5 text-[12px] font-medium text-fg-3">
        舰队 {{ fleet.fleet + 1 }}
      </h2>
      <div v-for="ship in fleet.ships" :key="ship.key">
        <button
          type="button"
          class="flex h-9 w-full items-center gap-1.5 px-2 text-left hover:bg-panel-2"
          :class="selectedShip && shipKey(selectedShip.fleet, selectedShip.ship) === ship.key ? 'bg-accent/8' : ''"
          :aria-expanded="expanded.has(ship.key)"
          @click="toggle(ship.key), emit('selectShip', fleet.fleet, ship.ship)"
        >
          <ChevronRight
            class="size-3.5 shrink-0 text-fg-3 transition-transform"
            :class="expanded.has(ship.key) ? 'rotate-90' : ''"
          />
          <span class="text-[12.5px] font-medium">舰船 {{ ship.ship + 1 }}</span>
          <span class="ml-auto flex items-center gap-0.5">
            <span
              v-for="cell in ship.cells"
              :key="cell.id"
              class="grid size-5 place-items-center rounded border border-line/70 bg-panel-2"
            >
              <EquipIcon
                v-if="cell.cell && cell.cell.index >= 0"
                :index="cell.cell.index"
                :name="cell.cell.name"
                :size="18"
                :radius="3"
              />
            </span>
          </span>
        </button>
        <div v-if="expanded.has(ship.key)">
          <SlotRow
            v-for="slot in ship.cells"
            :key="slot.id"
            :data-slot="slot.id"
            :slot="slot"
            :bitmap="bitmap"
            :n="number(slot)"
            :selected="slot.id === selectedId"
            :open="openFor === slot.id"
            :hovered="hoverId === slot.id"
            @select="emit('select', slot.id)"
            @remove="emit('remove', slot.id)"
            @toggle="emit('toggle', slot.id)"
            @pick="emit('pick', slot.id, $event)"
            @browse="emit('browse', slot.id)"
            @close="emit('closeDrop')"
            @hover="emit('hover', $event)"
          />
        </div>
      </div>
    </section>

    <section v-if="loose.length" class="border-t border-line">
      <h2 class="px-3 pt-3 pb-1.5 text-[12px] font-medium text-fg-3">自己画的框</h2>
      <SlotRow
        v-for="slot in loose"
        :key="slot.id"
        :data-slot="slot.id"
        :slot="slot"
        :bitmap="bitmap"
        :n="null"
        :selected="slot.id === selectedId"
        :open="openFor === slot.id"
        :hovered="hoverId === slot.id"
        @select="emit('select', slot.id)"
        @remove="emit('remove', slot.id)"
        @toggle="emit('toggle', slot.id)"
        @pick="emit('pick', slot.id, $event)"
        @browse="emit('browse', slot.id)"
        @close="emit('closeDrop')"
        @hover="emit('hover', $event)"
      />
    </section>
  </div>
</template>

