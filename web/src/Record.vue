<script setup lang="ts">
import { signed } from './library'
import { seats, type RecordLine } from './match'
import Tile from './Tile.vue'
defineProps<{line:RecordLine; names:string[]}>()
</script>
<template>
  <div class="record">
    <b>{{ line.label }}</b>
    <p><span v-for="i of seats.filter(i=>line.delta[i])" :key="i">{{ names[i] }} {{ signed(line.delta[i]) }}　</span></p>
    <small>{{ line.after.points.join(' / ') }} · {{ line.after.sticks }} 供托</small>
    <details v-for="{who,result,hand} in line.wins" :key="who">
      <summary>{{names[who]}} · {{result.points.toLocaleString('en-US')}} 点 · {{result.yakuman?result.yakuman+' 倍役满':result.han+' 番 '+result.fu+' 符'}}</summary>
      <div class="hand-view">
        <Tile v-for="(tile,i) in hand.tiles" :key="i" :tile="tile" :class="{winning:hand.win===i}"/>
        <span v-for="(meld,i) in hand.melds" :key="i"><Tile v-for="(tile,j) in meld.tiles" :key="j" :tile="tile"/></span>
      </div>
      <p>{{result.yaku.map(y=>y.name+' '+y.fanshu).join(' · ') || '无役'}}</p>
    </details>
  </div>
</template>
