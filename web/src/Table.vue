<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { append, formatName, handFor, player, presetName, ranking, replay, roundLabel, seat, seats, threshold, type Action, type Book } from './match'
import { exportFile, logFor, when, type Game, type Person } from './storage'
import { busy, changeBook, current, numbers, people, repeatGame, save, signed as format, status } from './library'
import Backup from './Backup.vue'
import Record from './Record.vue'
import { winds } from './tiles'
import type { Hand } from './scoring'
import type { Feedback } from './corrections'
import { enqueueFeedback, feedbackConsent } from './feedback'
import Editor from './Editor.vue'
import NewTable from './NewTable.vue'
import Modal from './Modal.vue'

const props=defineProps<{past?:Game}>()
const emit=defineEmits<{resume:[]; today:[]; archive:[]}>()
const game=computed(()=>props.past??current.value)
const active=computed(()=>game.value?.book)
const config = computed(() => active.value?.config)
const editor = ref<InstanceType<typeof Editor>>()
const setup = ref<InstanceType<typeof NewTable>>()
defineExpose({ guide: computed(() => editor.value?.guide ?? setup.value?.guide ??
  (config.value && { rules:config.value.rules })) })
const log = computed(() => active.value && logFor(active.value))
const state = computed(() => log.value?.state)
const error = ref('')
const visible = ref(100)
const history = computed(() => {
  const lines = log.value?.lines ?? []
  const last = lines.at(-1)
  // A manual settlement stays in the ledger for undo, outside the paginated records.
  const settlement = last?.entry.type === 'end' ? last : undefined
  const count = lines.length - (settlement ? 1 : 0)
  const start = Math.max(0, count - visible.value)
  return { settlement, records: lines.slice(start, count).reverse(), hasMore: start > 0 }
})
const modal = ref<''|'new'|'riichi'|'win'|'draw'|'confirm'|'resume'>('')
const who = ref(0)
const tenpai = ref<number[]>([])
const initial = ref<Hand>()
const pending = shallowRef<Book>()
const hands = ref<Hand[]>([])
// Keep photos out of Book, even when multiple winners share a single payment.
const samples: (Feedback | undefined)[] = []
watch(feedbackConsent, () => { samples.length = 0 })
const names = computed(() => seats.map(i => config.value!.names[player(i, state.value!.dealer)]))
const nextState = computed(() => pending.value && replay(pending.value).state)
const delta = computed(() => nextState.value?.points.map((p,i) => p-state.value!.points[i]))
const title = ref('')
const options = computed(() => seats.filter(i =>
  !hands.value.some(h => i===h.winner || i===h.loser)))
const disabledPlayer=computed(()=>game.value?.playerIds.some(id=>people.value.some(p=>p.id===id && !p.enabled)))
const otherLive=computed(()=>current.value && current.value!==game.value && !logFor(current.value.book).state.finished)
function close() {
  modal.value = ''
  pending.value = undefined
  error.value = ''
}
async function commit(next:Game, created:Person[]=[]) {
  if (busy.value) return
  const confirmed = initial.value && next.book===pending.value ? samples.slice() : []
  try {
    await save({ games:[next], people:created, currentId:next.book.id })
    visible.value = 100
    initial.value = undefined
    hands.value = []
    samples.length = 0
    for (const sample of confirmed) void enqueueFeedback(sample)
    close()
    if (props.past) emit('resume')
    window.scrollTo(0,0)
  } catch (e) { error.value = (e as Error).message }
}
function prepare(action: Action) {
  try {
    const next = append(active.value!,{ ...action,id:crypto.randomUUID() })
    const log = replay(next)
    title.value = action.type === 'undo' ? (state.value?.finished?'更正结算':'撤销上一笔') : log.lines.at(-1)!.label
    pending.value = next
    error.value = ''
    modal.value = 'confirm'
  } catch (e) { error.value = (e as Error).message }
}
function edit(wind: number) {
  close()
  const s = state.value!
  const h = handFor(s, player(wind,s.dealer))
  const other = hands.value[0]
  if (other) {
    h.method = 'ron'
    h.loser = other.loser
    h.special = other.special
    h.indicators = [...other.indicators]
    if (h.riichi) h.ura = [...(hands.value.find(h => h.riichi)?.ura ?? [])]
  }
  initial.value = h
  window.scrollTo(0,0)
}
function add(h: Hand, another: boolean, sample?: Feedback) {
  samples[hands.value.length] = sample
  if (!another) { prepare({type:'win', hands:[...hands.value,h]}); return }
  hands.value.push(h)
  modal.value = 'win'
}
function cancelPicker() {
  if (modal.value==='win' && initial.value) hands.value.pop()
  samples.length = hands.value.length
  close()
}
</script>

<template>
  <p role="alert" class="alert" v-if="error && !modal">{{ error }}</p>
  <template v-if="initial && config">
      <p class="notice" v-if="hands.length">已选 {{ hands.map(h => names[h.winner]).join('、') }} 荣和。本场、供托分配以合并预览为准。</p>
      <Editor ref="editor" :key="initial.winner" :initial="initial" :names="names" :shared="!!hands.length" :rules="config.rules"
        :can-add="hands.length+1 < config.maxWinners" @cancel="initial=undefined;hands=[];samples.length=0;close()" @save="add"/>
    </template>
    <div v-else-if="game && active && state && config && log" class="workspace">
      <div class="panel board" :class="{settled:state.finished}">
        <div class="board-heading">
          <div class="line">
            <h2>{{ state.finished ? '终局结算' : roundLabel(state) }}</h2>
            <span class="badge">{{ game.voided?'已作废':state.finished && !past?'✓ 已存入历史':status(game) }}</span>
          </div>
          <small>{{when(game)}}<template v-if="game.startedAt"> · 第 {{numbers.get(game.book.id)}} 场</template>
            · {{formatName(config.rounds)}} · {{presetName(config)}}{{game.practice?' · 练习':''}}</small>
          <small v-if="!state.finished">{{state.honba}} 本场 · {{state.sticks}} 供托</small>
        </div>
        <div v-if="state.finished" class="ranks">
          <div v-for="row of ranking(state.points,config)" :key="row.who" class="line">
            <b>{{config.ties==='share' && state.points.filter(p=>p===row.points).length>1?'并列':''}}{{ row.rank }}　{{ config.names[row.who] }}</b><span>{{ row.points.toLocaleString('en-US') }}</span>
            <strong :class="row.pt<0?'negative':'positive'">{{ format(row.pt) }} PT</strong>
          </div>
          <p v-if="history.settlement?.before.sticks">剩余 {{ history.settlement.before.sticks }} 根供托已归 {{ config.names[history.settlement.delta.findIndex(v => v > 0)] }}。</p>
        </div>
        <template v-else>
          <div class="players">
            <article v-for="(name,i) of config.names" :key="i" :class="{dealer: i===state.dealer}">
              <div class="line"><b>{{ winds[seat(i,state.dealer)] }} · {{ name }}</b><small v-if="i===state.dealer">庄</small></div>
              <strong>{{ state.points[i].toLocaleString('en-US') }}</strong>
              <div class="line">
                <button v-if="!past" :aria-label="name+'立直'" :disabled="!!state.riichi[i] || state.points[i]<1000" @click="who=i;modal='riichi'">{{ ['立直','已立直','双立直'][state.riichi[i]] }}</button>
                <button v-if="!past" class="primary" :aria-label="name+'和牌'" @click="edit(seat(i,state.dealer))">和牌</button>
              </div>
            </article>
          </div>
          <div class="wrap" v-if="!past">
            <button class="grow" @click="tenpai=seats.filter(i=>state!.riichi[i]);modal='draw'">流局</button>
            <button class="grow" @click="prepare({type:'end'})">{{ config.rounds ? '提前终局' : '终局结算' }}</button>
          </div>
        </template>
        <div v-if="!past && state.finished" class="wrap">
          <button class="primary grow" :disabled="busy" @click="disabledPlayer?modal='new':commit(repeatGame(game))">原班再来一场</button>
          <button class="grow" @click="modal='new'">换人或调座</button>
          <button class="link wide" @click="emit('today')">查看今日合计　›</button>
        </div>
        <template v-if="past && !game.voided && !state.finished">
          <button v-if="game===current" class="primary" @click="emit('resume')">回到本桌</button>
          <button v-else class="primary" @click="otherLive?modal='resume':commit(game)">继续本场</button>
        </template>
        <p v-if="config.rounds && history.settlement">本场提前终局，战绩中可勾选包含提前终局。</p>
        <details>
          <summary>本桌规则</summary>
          <p>{{ presetName(config) }}计分 · {{ config.start }} 起 · {{ config.target }} 返 · 头名奖励 {{ config.oka }} · 顺位马 {{ config.uma.join(' / ') }}</p>
          <p v-if="!config.rounds">东南西北循环，负分继续，手动终局。</p>
          <p v-else>终局线 {{ threshold(config) }} · {{ config.extension && config.rounds < 4 ? '未达标延长一场' : '不加赛' }} · {{ config.bust ? '负分结束' : '负分继续' }}</p>
          <p>同分{{ config.ties==='seat'?'按起庄顺序':'均分名次奖励' }} · {{ {integer:'整数',tenth:'一位小数',exact:'不取整'}[config.rounding] }} · {{ config.rules.red ? '有赤五' : '无赤五' }} · {{ config.rules.openTanyao?'允许食断':'禁止食断' }} · {{ config.rules.allowNoYaku ? '允许无役（0 番 30 符）' : '禁止无役' }}</p>
          <p>最多 {{ config.maxWinners }} 家荣和 · 供托归放铳者之后最近的赢家 · {{ config.honbaOnce?'仅头家收本场':'每家收本场' }} · 流局罚符 {{ config.drawPool }} · {{ config.rules.pao ? '开启包牌' : '关闭包牌' }}</p>
        </details>
        <button v-if="past" @click="exportFile(active)">导出本场</button>
        <Backup v-else :book="active">
          <button class="link" v-if="!state.finished" @click="modal='new'">新开一桌</button>
          <button class="link" @click="emit('archive')">历史与备份</button>
        </Backup>
      </div>
      <section class="panel history">
        <div class="line"><h2>逐局明细</h2>
          <button v-if="!game.voided && (!past||state.finished)" :disabled="!log.lines.length" class="link"
            @click="prepare({type:'undo'})">{{ state.finished?'更正结算':'撤销上一笔' }}</button></div>
        <p v-if="!history.records.length">{{ state.finished ? '本场没有逐局记录。' : '立直时先扣 1,000 点。点击和牌者录入手牌，核对收付后再记分。' }}</p>
        <Record v-for="line of history.records" :key="line.id" :line="line" :names="config.names" />
        <button v-if="history.hasMore" @click="visible+=100">显示更早记录</button>
      </section>
    </div>
    <div v-else class="panel narrow">
      <div class="line"><h2>开一桌四人日麻</h2><Backup/></div>
      <NewTable ref="setup" @create="commit"/>
    </div>
  <Modal v-if="modal" :title="({new:'新开一桌',riichi:'记录立直',draw:'流局处理',win:'选择另一位赢家',confirm:title,resume:'继续本场'})[modal]" @close="cancelPicker">
    <p class="alert" role="alert" v-if="error">{{ error }}</p>
    <NewTable v-if="modal==='new'" :existing="game" :pausing="!state?.finished" @create="commit"/>
    <template v-if="modal==='riichi' && config">
      <p>{{ config.names[who] }} 支付 1,000 点至供托。请确认立直已成立。</p>
      <div class="line"><button v-for="v of [1,2] as const" :key="v" class="grow" @click="prepare({type:'riichi',who,level:v})">{{ v===1?'立直':'双立直' }}</button></div>
    </template>
    <div v-if="modal==='win'" class="wrap"><button v-for="i of options" :key="i" @click="edit(i)">{{ names[i] }}</button></div>
    <template v-if="modal==='draw' && config && state">
      <p>勾选听牌玩家，立直者已选中。途中流局不收罚符，连庄并保留供托。</p>
      <div class="toggles"><label v-for="(name,i) of config.names" :key="i"><input type="checkbox" :value="i" v-model="tenpai" :disabled="!!state.riichi[i]">{{ name }}</label></div>
      <div class="line">
        <button @click="prepare({type:'abort'})">途中流局</button>
        <button class="primary" @click="prepare({type:'draw',tenpai})">荒牌流局</button>
      </div>
    </template>
    <template v-if="modal==='confirm' && game && pending && config && delta && nextState">
      <p class="alert" v-if="state?.finished">将撤销最后一笔并重新打开本场，暂时从战绩移除。{{otherLive?'当前牌局将暂停。':''}}</p>
      <div v-for="(v,i) of delta" :key="i" class="line">
        <b>{{ config.names[i] }}</b><span>{{ format(v) }}　→　{{ nextState.points[i] }}</span>
      </div>
      <p v-if="nextState.finished">确认后将结算并存入历史。</p>
      <p v-else>确认后 · {{ roundLabel(nextState) }} · {{ nextState.honba }} 本场 · {{ nextState.sticks }} 供托</p>
      <button class="wide primary" :disabled="busy" @click="commit(changeBook(game,pending))">确认入账</button>
    </template>
    <template v-if="modal==='resume' && game">
      <p>将暂停当前牌局，以后可从历史继续。</p>
      <button class="primary" :disabled="busy" @click="commit(game)">暂停本桌并继续</button>
    </template>
  </Modal>
</template>
