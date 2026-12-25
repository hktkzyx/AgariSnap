<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { checkConfig, defaults, formats, presetName, presets, seats, settlement, start } from './match'
import { busy, cloneConfig, linkSeats, people, seatError } from './library'
import { newGame, type Game, type Person } from './storage'
import Seats from './Seats.vue'
import Rules from './Rules.vue'
const props=defineProps<{ existing?: Game; pausing?:boolean }>()
const emit = defineEmits<{ create:[game:Game, created:Person[]] }>()
const c = reactive(props.existing ? cloneConfig(props.existing) : defaults())
const ids=ref(seats.map(i=>people.value.find(p=>p.enabled && p.id===props.existing?.playerIds[i])?.id??''))
const practice=ref(props.existing?.practice??false)
function create() {
  const {playerIds,created}=linkSeats(ids.value,c.names)
  emit('create',newGame(start(config.value),playerIds,practice.value),created)
}
defineExpose({ guide: computed(() => ({ rules:c.rules })) })
// Keep the user's finite-game settings available if they switch back. Save
// only effective ending rules so a hidden field cannot block a looping game.
const config = computed(() => ({
  ...c, extension: c.extension && (c.rounds === 1 || c.rounds === 2),
  bust: !!c.rounds && c.bust, agariYame: !!c.rounds && c.agariYame,
  endTarget: c.rounds ? c.endTarget : defaults().endTarget,
}))
const selected = computed(() => presetName(config.value))
const error = computed(() => {
  try { checkConfig(config.value); return seatError(ids.value) }
  catch(e) { return (e as Error).message }
})
</script>
<template>
  <div class="setup">
    <p>按东、南、西、北的行牌顺序填写四人，选择首局庄家。</p>
    <Seats v-model="ids" v-model:first="c.first" :names="c.names" />
    <label><input type="checkbox" v-model="practice">练习场（保留记录，不计战绩）</label>
    <div class="segments" aria-label="对局长度">
      <button v-for="f in formats" :key="f.rounds" :aria-pressed="c.rounds===f.rounds"
        @click="c.rounds=f.rounds">{{ f.name }}</button>
    </div>
    <p v-if="c.rounds===4">东、南、西、北各四局。北四局轮庄时终局，不再加赛。</p>
    <p v-if="c.rounds===0">北四局轮庄后回到东一局，点数和供托延续。负分也继续，点「终局结算」收桌。</p>
    <div class="fields">
      <div class="line"><b>计分预设</b><small>{{ selected }} · 仅设置分数与顺位</small></div>
      <div class="segments">
        <button v-for="p in presets" :key="p.name" :aria-pressed="selected===p.name"
          @click="Object.assign(c, settlement(p))">{{ p.name }}</button>
      </div>
      <div class="wrap nums">
        <label>起始分<input type="number" step="100" v-model.number="c.start"></label>
        <label>返点<input type="number" step="100" v-model.number="c.target"></label>
        <label>头名奖励<input type="number" v-model.number="c.oka"></label>
      </div>
      <div class="line"><b>顺位马</b><small>按第 1 至第 4 名排列</small></div>
      <div class="wrap nums">
        <input v-for="i in seats" :key="i" type="number" :aria-label="'第'+(i+1)+'名顺位马'" v-model.number="c.uma[i]">
      </div>
      <p v-if="c.rounds && (c.agariYame || (c.extension && c.rounds < 4))">返点用于算 PT，终局线为 {{ c.endTarget }} 点。可在下方修改。</p>
    </div>
    <details>
      <summary>同分与 PT 取整</summary>
      <div class="line"><label>同分 <select v-model="c.ties"><option value="seat">起庄顺序优先</option><option value="share">均分名次奖励</option></select></label>
        <label>取整 <select v-model="c.rounding"><option value="tenth">一位小数</option><option value="integer">整数</option><option value="exact">不取整</option></select></label>
      </div>
      <p>终局供托归头名，同分按起庄顺序。每人独立四舍五入，PT 合计可能不为零。</p>
    </details>
    <details>
      <summary>连庄、流局、荣和与终局</summary>
      <div class="line">
        <label>荒牌连庄 <select v-model="c.repeat"><option value="tenpai">庄家听牌</option><option value="always">始终连庄</option><option value="win">始终轮庄</option></select></label>
        <label>罚符 <select v-model="c.drawPool"><option :value="3000">3000</option><option :value="0">关闭</option></select></label>
      </div>
      <label>最多同时荣和 <select v-model="c.maxWinners"><option v-for="n in 3" :key="n" :value="n">{{ n }} 家</option></select></label>
      <label v-if="c.rounds" class="end-target">终局线<input type="number" step="100" v-model.number="c.endTarget"></label>
      <div class="toggles">
        <label><input type="checkbox" v-model="c.honbaOnce">仅头家收本场</label>
        <template v-if="c.rounds">
          <label><input type="checkbox" v-model="c.bust">负分结束</label>
          <label v-if="c.rounds < 4"><input type="checkbox" v-model="c.extension">未达终局线延长一场</label>
          <label><input type="checkbox" v-model="c.agariYame">末局庄家首位达标即止</label>
        </template>
      </div>
    </details>
    <details><summary>算分规则</summary><Rules :rules="c.rules" /></details>
    <p class="notice" v-if="pausing">当前牌局将暂停，之后可从历史继续。</p>
    <p class="alert" v-if="error">{{ error }}</p>
    <button class="primary wide" :disabled="!!error || busy" @click="create">{{ pausing ? '暂停本桌并新开' : '开始牌局' }}</button>
  </div>
</template>
