<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { append, handFor, player, ranking, replay, roundLabel, seat, seats, type Action, type Book } from './match'
import { exportFile, readFile, readTable, writeTable } from './storage'
import { winds } from './tiles'
import type { Hand } from './scoring'
import Editor from './Editor.vue'
import NewTable from './NewTable.vue'
import Modal from './Modal.vue'

const active = shallowRef<Book>()
const revision = ref<string>()
const config = computed(() => active.value?.config)
const log = computed(() => active.value && replay(active.value))
const state = computed(() => log.value?.state)
const ready = ref(false)
const error = ref('')
const busy = ref(false)
const modal = ref<''|'new'|'riichi'|'win'|'draw'|'confirm'|'restore'>('')
const who = ref(0)
const tenpai = ref<number[]>([])
const file = ref<HTMLInputElement>()
const imported = shallowRef<Book>()
const initial = ref<Hand>()
const pending = shallowRef<Book>()
const hands = ref<Hand[]>([])
const names = computed(() => seats.map(i => config.value!.names[player(i, state.value!.dealer)]))
const nextState = computed(() => pending.value && replay(pending.value).state)
const delta = computed(() => nextState.value?.points.map((p,i) => p-state.value!.points[i]))
const title = ref('')
const options = computed(() => seats.filter(i =>
  !hands.value.some(h => i===h.winner || i===h.loser)))
const format = (v:number) => (v>0 ? '+' : '') + v.toLocaleString('en-US', {maximumFractionDigits:4})

onMounted(async () => {
  try {
    const saved = await readTable()
    active.value = saved?.book
    revision.value = saved?.revision
    ready.value = true
  } catch { error.value = '无法读取本机账本，请检查浏览器存储权限。原数据未改动。' }
})
function close() {
  modal.value = ''
  pending.value = undefined
  imported.value = undefined
  error.value = ''
}
async function commit(book: Book) {
  if (busy.value) return
  busy.value = true
  try {
    const saved = await writeTable(book,revision.value)
    active.value = saved.book
    revision.value = saved.revision
    initial.value = undefined
    hands.value = []
    close()
    window.scrollTo(0,0)
  } catch (e) { error.value = (e as Error).message }
  finally { busy.value = false }
}
function prepare(action: Action) {
  try {
    const next = append(active.value!,{ ...action,id:crypto.randomUUID() })
    const log = replay(next)
    title.value = action.type === 'undo' ? '撤销上一笔' : log.lines.at(-1)!.label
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
function add(h: Hand, another: boolean) {
  if (!another) { prepare({type:'win', hands:[...hands.value,h]}); return }
  hands.value.push(h)
  modal.value = 'win'
}
function cancelPicker() {
  if (modal.value==='win' && initial.value) hands.value.pop()
  close()
}
async function restore(event: Event) {
  const input = event.target as HTMLInputElement
  const selected = input.files?.[0]
  input.value = ''
  if (!selected) return
  close()
  try { imported.value = await readFile(selected); modal.value = 'restore' }
  catch(e) { error.value = (e as Error).message }
}
</script>

<template>
  <p role="alert" class="alert" v-if="error && !modal">{{ error }}</p>
  <div v-if="!ready && !error" class="panel">正在恢复牌局…</div>
  <template v-if="ready">
    <input type="file" hidden accept=".json,application/json" aria-label="导入备份" ref="file" @change="restore">
    <template v-if="initial && config">
      <p class="notice" v-if="hands.length">已选 {{ hands.map(h => names[h.winner]).join('、') }} 荣和。本场、供托分配以合并预览为准。</p>
      <Editor :key="initial.winner" :initial="initial" :names="names" :shared="!!hands.length" :rules="config.rules"
        :can-add="hands.length+1 < config.maxWinners" @cancel="initial=undefined;hands=[];close()" @save="add"/>
    </template>
    <div v-else-if="active && state && config && log" class="workspace">
      <div class="panel board">
        <div class="line"><h2>{{ state.finished ? '终局结算' : roundLabel(state) }}</h2><small>{{ config.rounds===1?'东风战':'半庄' }} · {{ state.honba }} 本场 · {{ state.sticks }} 供托</small></div>
        <div v-if="state.finished" class="ranks">
          <div v-for="row of ranking(state.points,config)" :key="row.who" class="line">
            <b>{{ row.rank }}　{{ config.names[row.who] }}</b><span>{{ row.points.toLocaleString('en-US') }}</span>
            <strong>{{ format(row.pt) }} PT</strong>
          </div>
        </div>
        <template v-else>
          <div class="players">
            <article v-for="(name,i) of config.names" :key="i" :class="{dealer: i===state.dealer}">
              <div class="line"><b>{{ winds[seat(i,state.dealer)] }} · {{ name }}</b><small v-if="i===state.dealer">庄</small></div>
              <strong>{{ state.points[i].toLocaleString('en-US') }}</strong>
              <div class="line">
                <button :aria-label="name+'立直'" :disabled="!!state.riichi[i] || state.points[i]<1000" @click="who=i;modal='riichi'">{{ ['立直','已立直','双立直'][state.riichi[i]] }}</button>
                <button class="primary" :aria-label="name+'和牌'" @click="edit(seat(i,state.dealer))">和牌</button>
              </div>
            </article>
          </div>
          <div class="wrap">
            <button class="grow" @click="tenpai=seats.filter(i=>state!.riichi[i]);modal='draw'">流局</button>
            <button class="grow" @click="prepare({type:'end'})">提前终局</button>
          </div>
        </template>
        <details>
          <summary>本桌规则</summary>
          <p>{{ config.start }} 起 · {{ config.target }} 返 · 头名奖励 {{ config.oka }} · 顺位马 {{ config.uma.join(' / ') }}</p>
          <p>同分{{ config.ties==='seat'?'按起庄顺序':'均分名次奖励' }} · {{ {integer:'整数',tenth:'一位小数',exact:'不取整'}[config.rounding] }} · {{ config.rules.red ? '有赤五' : '无赤五' }} · {{ config.rules.openTanyao?'允许食断':'禁止食断' }}</p>
          <p>最多 {{ config.maxWinners }} 家荣和 · 供托归放铳者之后最近的赢家 · {{ config.honbaOnce?'仅头家收本场':'每家收本场' }} · 流局罚符 {{ config.drawPool }}</p>
        </details>
        <div class="wrap"><button @click="exportFile(active)">导出</button><button @click="file?.click()">导入</button>
          <button class="link" @click="modal='new'">新开一桌</button></div>
      </div>
      <section class="panel history">
        <div class="line"><h2>计分记录</h2><button :disabled="!log.lines.length" class="link" @click="prepare({type:'undo'})">撤销上一笔</button></div>
        <p v-if="!log.lines.length">立直时先扣 1,000 点。点击和牌者录入手牌，核对收付后再记分。</p>
        <div v-for="line of log.lines.slice().reverse()" :key="line.id" class="record">
          <b>{{ line.label }}</b>
          <p><span v-for="i of seats.filter(i=>line.delta[i])" :key="i">{{ config.names[i] }} {{ format(line.delta[i]) }}　</span></p>
          <small>{{ line.after.points.join(' / ') }} · {{ line.after.sticks }} 供托</small>
        </div>
      </section>
    </div>
    <div v-else class="panel narrow">
      <div class="line"><h2>开一桌四人日麻</h2><button class="link" @click="file?.click()">导入备份</button></div>
      <NewTable @create="commit"/>
    </div>
  </template>
  <Modal v-if="modal" :title="({new:'新开一桌',riichi:'记录立直',draw:'流局处理',win:'选择另一位赢家',confirm:title,restore:'导入牌局'})[modal]" @close="cancelPicker">
    <p class="alert" role="alert" v-if="error">{{ error }}</p>
    <NewTable v-if="modal==='new'" :existing="config" @create="commit"/>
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
    <template v-if="modal==='confirm' && pending && config && delta && nextState">
      <div v-for="(v,i) of delta" :key="i" class="line">
        <b>{{ config.names[i] }}</b><span>{{ format(v) }}　→　{{ nextState.points[i] }}</span>
      </div>
      <p>确认后 · {{ nextState.finished ? '终局' : roundLabel(nextState) }} · {{ nextState.honba }} 本场 · {{ nextState.sticks }} 供托</p>
      <button class="wide primary" :disabled="busy" @click="commit(pending)">确认入账</button>
    </template>
    <template v-if="modal==='restore' && imported">
      <p>{{ imported.config.names.join('、') }} · {{ imported.entries.length }} 笔操作。导入将替换本机现有牌局。</p>
      <button class="wide primary" :disabled="busy" @click="commit(imported)">确认导入</button>
    </template>
  </Modal>
</template>
