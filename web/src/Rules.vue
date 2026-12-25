<script setup lang="ts">
import type { Rules } from './scoring'
defineProps<{ rules: Rules }>()
const labels = {
  red: '万筒索各一赤五', openTanyao: '食断', ura: '里宝牌', doubleYakuman: '双倍役满',
  kiriage: '切上满贯', pao: '包牌', allowNoYaku: '允许无役',
}
</script>
<template>
  <div class="toggles">
    <label v-for="(name,key) in labels" :key="key"><input type="checkbox" v-model="rules[key]">{{ name }}</label>
  </div>
  <p v-if="rules.allowNoYaku">已和但无役时自动按 0 番 30 符结算，不计宝牌和赤宝牌。有役时照常计分。</p>
</template>
