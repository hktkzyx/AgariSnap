<script setup lang="ts">
import { computed } from 'vue'
import { label, numerals, type Face } from './tiles'

const props = defineProps<{ tile: Face }>()
const n = computed(() => Number(props.tile[0]) || 5)
const red = '#b12a23', ink = '#192f45', green = '#136042'
const marks = computed(() => {
  const bamboo = props.tile[1] === 's'
  const pair = (y: number) => [[8,y], [22,y]]
  const triple = (y: number) => [[6,y], [15,y], [24,y]]
  switch (n.value) {
    case 2: return [[15,12],[15,30]]
    case 3: return bamboo ? [[15,10], ...pair(30)] : [[7,9],[15,21],[23,33]]
    case 4: return [...pair(11), ...pair(31)]
    case 5: return [...pair(9), [15,21], ...pair(33)]
    case 6: return bamboo ? [...triple(11), ...triple(31)] : [...pair(8), ...pair(21), ...pair(34)]
    case 7: return bamboo ? [[15,8], ...triple(21), ...triple(34)]
      : [[6,6],[15,11],[24,16], ...pair(24), ...pair(35)]
    case 8: return [...pair(6), ...pair(16), ...pair(26), ...pair(36)]
    case 9: return [...triple(8), ...triple(21), ...triple(34)]
    default: return []
  }
})
function color(i: number) {
  if (props.tile[0] === '0' || (n.value === 5 && i === 2)) return red
  if (props.tile[1] === 's') return n.value === 7 && !i ? red : green
  return ([[], [], [ink,green], [ink,red,green], [green,ink,ink,green],
    [ink,ink,red,ink,ink], [green,green], [green,green,green], [], [green,green,green,red,red,red]][n.value][i])
    ?? (n.value === 6 || n.value === 7 ? red : ink)
}
</script>
<template>
  <svg class="tile" viewBox="0 0 30 42" aria-hidden="true" text-anchor="middle" font-family="serif" font-weight="900">
    <text v-if="tile === 'unknown'" x="15" y="31" font-size="27" :fill="red">?</text>
    <g v-else-if="tile[1] === 'm'" font-size="18">
      <text x="15" y="18" :fill="tile[0] === '0' ? red : ink">{{ numerals[n] }}</text>
      <text x="15" y="37" :fill="red">萬</text>
    </g>
    <rect v-else-if="tile === '5z'" x="4" y="5" width="22" height="32" fill="none" rx="2" stroke="#425978" stroke-width="2.4"/>
    <text v-else-if="tile[1] === 'z'" x="15" y="30" font-size="25" :fill="n === 6 ? green : n === 7 ? red : ink">
      {{ n === 6 ? '發' : label(tile) }}
    </text>
    <g v-else-if="tile === '1p'" transform="translate(15 21)">
      <circle r="12" :stroke="ink" stroke-width="1.6" fill="none"/>
      <path v-for="i in 12" :key="i" :transform="'rotate('+i*30+')'" d="M0-11 Q4-7 0-5 Q-4-7 0-11Z" :fill="i%2 ? ink : green"/>
      <circle r="4" :fill="red"/><circle r="1.7" fill="#fff"/>
    </g>
    <g v-else-if="tile === '1s'">
      <path fill="#14624b" d="M10 12Q4 2 15 5C25 10 14 17 26 21Q22 26 15 26L6 38 9 25 3 32C4 18 18 21 14 11Z"/>
      <path fill="#b43428" d="M4 12L10 8 11 12Z M12 20Q23 16 23 22Q14 26 12 20M15 27l3 6h6l-4-2-3-5"/>
      <circle cx="13" cy="9" r="1" fill="white"/>
    </g>
    <path v-else-if="tile === '8s'" d="M5 5L11 19H19L25 5M5 37L11 23H19L25 37M5 13L3 21L5 29M25 13L27 21L25 29" stroke="#14624b" stroke-width="3.3" fill="none"/>
    <g v-else v-for="([x, y], i) in marks" :key="i" :transform="'translate('+x+' '+y+')'" :fill="color(i)">
      <g v-if="tile[1] === 'p'">
        <circle :r="n < 5 ? 5.8 : n >= 7 ? 4 : 4.9"/>
        <circle :r="n < 5 ? 3.3 : 2.4" stroke="#fffcf2" fill="none" stroke-width="1.1"/>
      </g>
      <g v-else :transform="n < 7 ? 'scale(1 1.45)' : ''">
        <rect x="-2.6" y="-5" width="5.2" height="10" rx="1.6"/>
        <path d="M-1 -4V4M-3 0H3" stroke="#fff" stroke-width=".9"/>
      </g>
    </g>
  </svg>
</template>
