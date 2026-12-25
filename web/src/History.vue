<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatName, presetName, ranking } from './match'
import { dateOf, logFor, when, type Game } from './storage'
import { busy, current, games, linkSeats, numbers, people, personName, save, seatError, signed, status } from './library'
import { daysAgo, inRange } from './stats'
import Backup from './Backup.vue'
import Seats from './Seats.vue'
import Modal from './Modal.vue'
import Table from './Table.vue'

defineEmits<{ resume:[]; today:[] }>()
const selected=ref('')
const detail=computed(()=>games.value.find(g=>g.book.id===selected.value))
const filter=ref('全部')
const player=ref('')
const from=ref(''), to=ref('')
const pageSize=ref(50)
const today=daysAgo(0)
const filtered=computed(()=>games.value.filter(g=>(
  (filter.value==='全部'||(filter.value==='未结算'?!g.voided && !logFor(g.book).state.finished:status(g)===filter.value)) &&
  (!player.value||g.playerIds.includes(player.value)) && inRange(g,from.value,to.value)
)))
const cards=computed(()=>filtered.value.slice(0,pageSize.value).map(g=>{
  const {state}=logFor(g.book)
  const names=g.book.config.names
  return {game:g,day:dateOf(g)??'日期待补',state,rows:ranking(state.points,g.book.config)
    .map(r=>({name:names[r.who],value:state.finished?signed(r.pt):r.points.toLocaleString('en-US'),pt:r.pt}))}
}))
const modal=ref<''|'edit'|'void'|'remove'>('')
const error=ref('')
const ids=ref<string[]>([])
const date=ref('')
const practice=ref(false)
function manage(g:Game) {
  ids.value=g.playerIds.map(id=>id??'')
  date.value=dateOf(g)??''
  practice.value=g.practice
  error.value=''
  modal.value='edit'
}
function open(id='') {
  selected.value=id
  window.scrollTo(0,0)
}
async function confirm(g:Game) {
  try {
    if (modal.value==='edit') {
      const {playerIds,created}=linkSeats(ids.value,g.book.config.names)
      const startedAt=date.value?date.value+(g.startedAt?.slice(10)??'T00:00:00.000'):null
      await save({games:[{ ...g, startedAt, playerIds, practice:practice.value }], people:created})
    } else if (modal.value==='remove') {
      await save({removeGameId:g.book.id})
      open()
    } else if (modal.value==='void') {
      const currentId=g===current.value?null:current.value?.book.id??null
      await save({games:[{...g, voided:!g.voided}],currentId})
    }
    modal.value=''
  } catch(e) { error.value=(e as Error).message }
}
</script>
<template>
  <template v-if="detail">
    <div class="line detail-actions">
      <button class="link" @click="open()">‹ 返回历史</button>
      <button @click="manage(detail)">日期与牌友</button>
      <button class="link" @click="error='';modal='void'">{{detail.voided?'恢复记录':'作废'}}</button>
      <button class="link danger" @click="error='';modal='remove'">删除</button>
    </div>
    <Table :past="detail" @resume="$emit('resume')"/>
    <Modal v-if="modal" :title="modal==='edit'?'日期与牌友':modal==='remove'?'删除本场':detail.voided?'恢复记录':'作废本场'" @close="modal=''">
      <template v-if="modal==='edit'">
        <label>开桌日期 <input type="date" v-model="date"></label>
        <Seats fixed v-model="ids" :names="detail.book.config.names"/>
        <label><input type="checkbox" v-model="practice">练习场（不计战绩）</label>
        <p class="alert" v-if="seatError(ids)">{{seatError(ids)}}</p>
      </template>
      <template v-else-if="modal==='remove'">
        <div>
          <p>{{when(detail)}}<template v-if="detail.startedAt"> · 第 {{numbers.get(detail.book.id)}} 场</template> · {{status(detail)}}</p>
          <b>{{detail.book.config.names.join('、')}}</b>
        </div>
        <p class="alert">将从本机永久删除本场和全部逐局明细，无法撤销。战绩会重新计算，牌友档案会保留。</p>
      </template>
      <p v-else>{{detail.voided?'恢复后按原状态参与统计，未结算的牌局可继续。':'保留原始明细，移出本桌和战绩。可从历史恢复。'}}</p>
      <p class="alert" v-if="error" role="alert">{{error}}</p>
      <div class="line">
        <button v-if="modal==='remove'" class="grow" :disabled="busy" @click="modal=''">取消</button>
        <button class="primary grow" :class="{danger:modal==='remove'}" :disabled="busy || (modal==='edit' && !!seatError(ids))" @click="confirm(detail)">
          {{modal==='edit'?'保存':modal==='remove'?'确认删除':detail.voided?'确认恢复':'确认作废'}}
        </button>
      </div>
    </Modal>
  </template>
  <div v-else class="narrow page">
    <div class="line"><h2>牌局历史</h2><Backup all/></div>
    <p>牌局和牌友保存在本机。换机、换网址或清理浏览器前请全库备份。</p>
    <div class="segments">
      <button v-for="item of ['全部','已结算','未结算','已作废']" :key="item" :aria-pressed="filter===item" @click="filter=item">{{item}}</button>
    </div>
    <details>
      <summary>按日期或牌友筛选{{from||to||player?' · 已筛选':''}}</summary>
      <div class="wrap dates">
        <label>从 <input type="date" v-model="from"></label>
        <label>到 <input type="date" v-model="to"></label>
        <select aria-label="筛选牌友" v-model="player"><option value="">全部牌友</option>
          <option v-for="p in people" :key="p.id" :value="p.id">{{personName(p)}}</option>
        </select>
        <button class="link" @click="from='';to='';player=''">清除筛选</button>
      </div>
    </details>
    <p v-if="!cards.length" class="panel empty">{{games.length?'没有符合条件的牌局。':'开桌后会自动保存每一场。已有单场备份可以从上方导入。'}}</p>
    <template v-for="({game,day,state,rows},i) of cards" :key="game.book.id">
      <div v-if="cards[i-1]?.day!==day" class="line">
        <h3>{{day===today?'今天':day}}</h3>
        <button class="link" v-if="day===today" @click="$emit('today')">今日合计　›</button>
      </div>
      <button class="panel game-card" @click="open(game.book.id)">
        <span class="line">
          <b v-if="game.startedAt">第 {{numbers.get(game.book.id)}} 场　{{game.startedAt.slice(11,16)}}</b>
          <small>{{formatName(game.book.config.rounds)}} · {{presetName(game.book.config)}}　{{game.practice?'练习 · ':''}}{{status(game)}} {{state.finished?'PT':'点'}} ›</small>
        </span>
        <span class="four-grid">
          <span v-for="r in rows" :key="r.name"><span>{{r.name}}</span>
            <strong :class="state.finished?(r.pt<0?'negative':'positive'):''">{{r.value}}</strong>
          </span>
        </span>
      </button>
    </template>
    <button v-if="filtered.length>pageSize" @click="pageSize+=50">显示更早牌局</button>
  </div>
</template>
