<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ suit: 'm' | 's' | 'p', rank: number }>()
const positions = computed(() => {
  const n = props.rank
  if (n === 3) return [[15, 9], [8, 30], [22, 30]]
  const rows = n === 8 ? [6, 16, 26, 36] : n === 6 ? [9, 21, 33] : [10, 32]
  const pairs = rows.flatMap(y => [[8, y], [22, y]])
  return n === 5 ? [...pairs, [15, 21]] : pairs
})
</script>

<template>
  <svg viewBox="0 0 30 42" aria-hidden="true">
    <g v-if="suit === 'm'" text-anchor="middle" font-family="serif" font-weight="900" font-size="18">
      <text x="15" y="18" fill="#172f36">{{ rank === 2 ? '二' : rank === 3 ? '三' : '四' }}</text>
      <text x="15" y="37" fill="#b53628">萬</text>
    </g>
    <g v-else v-for="([x, y], i) in positions" :key="i">
      <g v-if="suit === 'p'" :fill="i === 4 && rank === 5 ? '#be3e2e' : i < 2 && rank === 6 ? '#197355' : '#203c55'">
        <circle :cx="x" :cy="y" r="4.8"/>
        <circle :cx="x" :cy="y" r="2.6" stroke="#fffdec" fill="none" stroke-width="1.2"/>
      </g>
      <g v-else :fill="i === 4 && rank === 5 ? '#b52f21' : '#146757'">
        <rect :x="x - 2.8" :y="y - 4.7" width="5.6" height="9.4" rx="2"/>
        <path :d="'M' + (x - 4) + ' ' + y + 'h8'" stroke="#fffcf1" stroke-width="1"/>
      </g>
    </g>
  </svg>
</template>
