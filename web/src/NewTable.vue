<script setup lang="ts">
import { computed, reactive } from 'vue'
import { checkConfig, defaults, seats, start, type Book, type Config } from './match'
import Rules from './Rules.vue'
defineProps<{ existing?: Config }>()
const emit = defineEmits<{ create:[book:Book] }>()
const c = reactive(defaults())
const error = computed(() => {
  try { checkConfig(c); return '' }
  catch(e) { return (e as Error).message }
})
</script>
<template>
  <div class="setup">
    <p>按东、南、西、北的行牌顺序填写四人，选择首局庄家。</p>
    <div class="players">
      <label v-for="i in seats" :key="i">
        <input type="radio" v-model="c.first" :value="i" :aria-label="'座位'+(i+1)+'起庄'">
        <input type="text" v-model.trim="c.names[i]" maxlength="16" :aria-label="'玩家'+(i+1)">
        <small v-if="c.first===i">庄</small>
      </label>
    </div>
    <div class="segments"><button :aria-pressed="c.rounds===1" @click="c.rounds=1">东风战</button><button :aria-pressed="c.rounds===2" @click="c.rounds=2">半庄</button></div>
    <div class="wrap nums">
      <label>起始分<input type="number" step="100" v-model.number="c.start"></label>
      <label>返点<input type="number" step="100" v-model.number="c.target"></label>
      <label>头名奖励<input type="number" v-model.number="c.oka"></label>
    </div>
    <details>
      <summary>顺位马与 PT</summary>
      <div class="wrap nums"><label v-for="i in seats" :key="i">第 {{ i+1 }} 名<input type="number" v-model.number="c.uma[i]"></label></div>
      <div class="line"><label>同分 <select v-model="c.ties"><option value="seat">起庄顺序优先</option><option value="share">均分名次奖励</option></select></label>
        <label>取整 <select v-model="c.rounding"><option value="tenth">一位小数</option><option value="integer">整数</option><option value="exact">不取整</option></select></label>
      </div>
      <p>终局供托归头名，同分按起庄顺序。每人独立四舍五入，PT 合计可能不为零。</p>
    </details>
    <details>
      <summary>连庄、流局与荣和</summary>
      <div class="line">
        <label>荒牌连庄 <select v-model="c.repeat"><option value="tenpai">庄家听牌</option><option value="always">始终连庄</option><option value="win">始终轮庄</option></select></label>
        <label>罚符 <select v-model="c.drawPool"><option :value="3000">3000</option><option :value="0">关闭</option></select></label>
      </div>
      <label>最多同时荣和 <select v-model="c.maxWinners"><option v-for="n in 3" :key="n" :value="n">{{ n }} 家</option></select></label>
      <div class="toggles">
        <label><input type="checkbox" v-model="c.honbaOnce">仅头家收本场</label>
        <label><input type="checkbox" v-model="c.bust">负分结束</label>
        <label><input type="checkbox" v-model="c.extension">未达返点延长一场</label>
        <label><input type="checkbox" v-model="c.agariYame">末局庄家首位达标即止</label>
      </div>
    </details>
    <details><summary>算分规则</summary><Rules :rules="c.rules" /></details>
    <p class="alert" v-if="existing">新牌局将替换本机当前牌局。请先导出需要保存的记录。</p>
    <p class="alert" v-if="error">{{ error }}</p>
    <button class="primary wide" :disabled="!!error" @click="emit('create',start(c))">{{ existing ? '替换并开桌' : '开始牌局' }}</button>
  </div>
</template>
