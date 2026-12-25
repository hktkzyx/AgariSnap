<script setup lang="ts">
import { seats } from './match'
import { createId, people, personName } from './library'

const props=defineProps<{names:string[]; fixed?:boolean}>()
const ids=defineModel<string[]>({required:true})
const first=defineModel<number>('first')
function choose(i:number,id:string) {
  const other=ids.value.indexOf(id)
  const candidate=people.value.find(p=>p.id===id)
  if (candidate && other!==-1 && other!==i) {
    ids.value[other]=ids.value[i]
    if (!props.fixed) [props.names[other],props.names[i]]=[props.names[i],props.names[other]]
  } else if (candidate && !props.fixed) props.names[i]=candidate.name
  ids.value[i]=id
}
</script>
<template>
  <div class="seat-picker">
    <div v-for="i in seats" :key="i">
      <b v-if="fixed">{{ names[i] }}</b>
      <label v-else>
        <input type="radio" v-model="first" :value="i" :aria-label="'座位'+(i+1)+'起庄'">
        <input type="text" v-model.trim="names[i]" maxlength="16" :aria-label="'玩家'+(i+1)">
        <small v-if="first===i">庄</small>
      </label>
      <select :aria-label="'座位'+(i+1)+'牌友'" :value="ids[i]" @change="choose(i,($event.target as HTMLSelectElement).value)">
        <option value="">临时玩家</option>
        <option :value="createId">＋ 存为新牌友</option>
        <option v-for="p in people.filter(p=>fixed || p.enabled)" :key="p.id" :value="p.id">
          {{ personName(p) }}{{ p.enabled?'':'（停用）' }}
        </option>
      </select>
    </div>
  </div>
  <p>{{ fixed?'只更改战绩归属，保留当时的称呼。':'选择已有牌友可换座。输入称呼后可选「存为新牌友」。' }}临时玩家按场分别统计。</p>
</template>
