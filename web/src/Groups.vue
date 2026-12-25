<script setup lang="ts">
import { computed, ref } from 'vue'
import { encodeMeld, kinds, meldSize, type Hand, type Kind, type Meld, type Rules } from './scoring'
import { dora, label, type Tile as Code } from './tiles'
import Tile from './Tile.vue'
import Palette from './Palette.vue'
import Modal from './Modal.vue'

const props = defineProps<{ hand: Hand; rules: Rules; shared: boolean }>()
const panel = ref<'melds'|'indicators'|'ura'>()
const rows = { indicators:'表指示牌', ura:'里指示牌' }
const draft = ref<Meld>({ kind:'chi', from:3, tiles:[] })
const faces = ref<Code[]>([])
const editing = ref(-1)
function openMeld(i = -1) {
  editing.value = i
  draft.value = i >= 0 ? structuredCopy(props.hand.melds[i]) : { kind:'chi', from:3, tiles:[] }
  panel.value = 'melds'
}
function structuredCopy(m: Meld) { return { ...m, tiles:[...m.tiles] } }
function change(kind: Kind) {
  draft.value = { kind, tiles:[], from:kind === 'chi' ? 3 : null }
}
const max = computed(() => panel.value === 'melds' ? meldSize(draft.value.kind) : 5)
const selected = computed(() => panel.value === 'melds' ? draft.value.tiles : faces.value)
function apply() {
  if (!panel.value) return
  if (panel.value === 'melds') {
    if (editing.value < 0) props.hand.melds.push(draft.value)
    else props.hand.melds[editing.value] = draft.value
  } else props.hand[panel.value] = faces.value
  panel.value = undefined
}
function openRow(row: 'indicators'|'ura') {
  faces.value = [...props.hand[row]]
  panel.value = row
}
</script>
<template>
  <div class="fields" id="melds">
    <div class="line"><b>副露与杠</b>
      <button class="link" :disabled="hand.melds.length >= 4" @click="openMeld()">＋ 添加吃碰杠</button>
    </div>
    <div class="wrap">
      <button v-for="(m,i) in hand.melds" :key="i" @click="openMeld(i)" class="meld">
        {{ kinds[m.kind] }} <Tile v-for="(t,j) of m.tiles" :key="j" :tile="t" />
        {{ m.from ? ['','下家','对家','上家'][m.from] : '' }}
      </button>
    </div>
    <template v-for="(name,field) in rows" :key="field">
      <div :id="field" class="line" v-if="field === 'indicators' || (hand.riichi && rules.ura) || hand.ura.length">
        <b>{{ name }}</b>
        <button :aria-label="name" class="meld" :disabled="field === 'indicators' && shared" @click="openRow(field)">
          <template v-if="hand[field].length">
            <Tile v-for="(t,i) of hand[field]" :key="i" :tile="t" />
            <span>→ {{ hand[field].map(t => label(dora(t))).join('、') }}</span>
          </template>
          <span v-else>＋ 选择指示牌</span>
        </button>
      </div>
    </template>
  </div>
  <Modal v-if="panel" :title="panel === 'melds' ? '副露与杠' : rows[panel]" @close="panel=undefined">
    <template v-if="panel === 'melds'">
      <div class="segments">
        <button v-for="(name,k) of kinds" :key="k" :aria-pressed="draft.kind === k" @click="change(k)">{{ name }}</button>
      </div>
      <p>按鸣牌先后添加整组，不要在手牌中重复输入。{{ draft.kind === 'closedKan' ? '请录入全部四张。' : '先点鸣来的牌，加杠张最后选。' }}</p>
      <div class="line" v-if="draft.kind !== 'closedKan'">
        来源
        <select aria-label="副露来源" v-model="draft.from" :disabled="draft.kind === 'chi'">
          <option :value="null">选择来源</option><option :value="3">上家</option>
          <option :value="2">对家</option><option :value="1">下家</option>
        </select>
      </div>
    </template>
    <p v-else>点选翻开的{{ rows[panel] }}，含杠指示牌。右侧显示对应的宝牌。</p>
    <div class="line">
      <div class="meld">
        <button v-for="(t,i) of selected" :key="i" @click="selected.splice(i,1)" :aria-label="'移除'+label(t)"><Tile :tile="t" /></button>
        <small>{{ selected.length }} / {{ max }}</small>
      </div>
      <span v-if="panel !== 'melds'">{{ selected.map(t => label(dora(t))).join('、') }}</span>
      <button class="link" @click="selected.splice(0)">清空</button>
    </div>
    <Palette :red="rules.red" @pick="t => selected.length < max && selected.push(t)"/>
    <p class="alert" v-if="panel === 'melds' && selected.length === max && !encodeMeld(draft)">请检查组合和来源，吃牌须为同花色顺子。</p>
    <div class="line">
      <button v-if="panel === 'melds' && editing >= 0" class="danger" @click="hand.melds.splice(editing,1); panel=undefined">删除本组</button>
      <button class="primary grow" :disabled="panel === 'melds' && !encodeMeld(draft)" @click="apply">确定</button>
    </div>
  </Modal>
</template>
