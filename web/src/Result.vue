<script setup lang="ts">
import { type Hand, type Score } from './scoring'
import { winds } from './tiles'
defineProps<{ result: Score; hand: Hand; names: string[] }>()
const format = (p: number) => p.toLocaleString('en-US')
</script>
<template>
  <section class="score" aria-live="polite" aria-label="支付预览">
    <div class="line">
      <b>支付预览</b>
      <span>{{ winds[hand.wind] }}场 · {{ hand.honba }} 本场 · {{ hand.sticks }} 供托</span>
    </div>
    <div class="points"><strong>{{ format(result.points) }}</strong> 点
      <span v-if="result.yakuman">{{ result.yakuman > 1 ? result.yakuman+' 倍' : '' }}役满</span>
      <span v-else>{{ result.han }} 番 {{ result.fu }} 符</span>
    </div>
    <div class="yaku">
      <span v-if="result.han === 0">无役</span>
      <span v-for="y of result.yaku" :key="y.name">{{ y.name }} {{ typeof y.fanshu === 'number' ? y.fanshu : '' }}</span>
    </div>
    <p v-if="hand.method === 'ron'">{{ names[hand.loser!] }} 放铳 → {{ names[hand.winner] }} 荣和</p>
    <p v-else>{{ names[hand.winner] }} 自摸</p>
    <div class="payments"><div v-for="(p,i) of result.payments" :key="i">
      <small>{{ names[i] }}</small><b :class="{plus:p>0}">{{ p>0 ? '+' : '' }}{{ format(p) }}</b>
    </div></div>
    <small>收付已含本场与供托。请自行核对振听与出牌历史。</small>
  </section>
</template>
