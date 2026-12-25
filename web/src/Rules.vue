<script setup lang="ts">
import type { Rules } from './scoring'
defineProps<{ rules: Rules }>()
const labels = { red: '万筒索各一赤五', openTanyao: '食断', ura: '里宝牌', doubleYakuman: '双倍役满', kiriage: '切上满贯', pao: '包牌' }
</script>
<template>
  <div class="toggles">
    <label v-for="(name,key) in labels" :key="key"><input type="checkbox" v-model="rules[key]">{{ name }}</label>
  </div>
</template>
