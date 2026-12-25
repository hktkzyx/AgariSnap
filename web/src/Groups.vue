<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { encodeMeld, kinds, meldSize, needsSource, targetSize, type Hand, type Kind, type Meld, type Rules } from './scoring'
import { rackSets, repeatedTiles, type RackSet } from './melds'
import { dora, label, type Tile as Code } from './tiles'
import Tile from './Tile.vue'
import Palette from './Palette.vue'
import Modal from './Modal.vue'

const props = defineProps<{
  hand: Hand; rules: Rules; shared: boolean; fixedRules: boolean; blocked: number[]; picked?: number
}>()
const emit = defineEmits<{ take: [indices: number[]]; restore: [tiles: Code[]]; open: [] }>()
const panel = ref<'melds'|'indicators'|'ura'>()
const rows = { indicators:'表指示牌', ura:'里指示牌' }
const draft = ref<Meld>({ kind:'chi', from:3, tiles:[] })
const faces = ref<Code[]>([])
const editing = ref(-1)
const pao = ref(props.rules.pao)
const anchor = ref<number>()
const take = shallowRef<number[]>([])
const canPick = computed(() => props.picked !== undefined && props.hand.melds.length < 4 &&
  rackSets(props.hand, props.rules, props.blocked, props.picked).length > 0)
defineExpose({ canPick, openPicked: () => openMeld(-1, props.picked) })
const choices = computed(() => editing.value >= 0 ? [] :
  rackSets(props.hand, props.rules, props.blocked, anchor.value))
const rackKind = (kind: Kind) => meldSize(kind) === 4 ? 'kan' : kind
const matching = computed(() => choices.value.filter(o => o.kind === rackKind(draft.value.kind)))
const manual = computed(() => editing.value >= 0 ||
  (anchor.value === undefined && props.hand.tiles.length <= targetSize(props.hand) - 3))
const valid = computed(() => encodeMeld(draft.value, pao.value))
function available(kind: Kind) {
  if (props.hand.riichi && kind !== 'closedKan') return false
  return manual.value || choices.value.some(o => o.kind === rackKind(kind))
}

function openMeld(i = -1, picked?: number) {
  emit('open')
  editing.value = i
  pao.value = props.rules.pao
  anchor.value = picked
  take.value = []
  if (i >= 0) {
    const m = props.hand.melds[i]
    draft.value = { ...m, tiles:[...m.tiles] }
  } else {
    const kind = choices.value.some(o => o.kind === 'pon') ? 'pon' : props.hand.riichi ? 'closedKan' : 'chi'
    draft.value = { kind, from:kind === 'chi' ? 3 : null, tiles:[] }
    if (picked !== undefined && matching.value.length === 1) choose(matching.value[0])
  }
  panel.value = 'melds'
}
function change(kind: Kind) {
  const old = draft.value
  if (old.kind === kind) return
  const from = kind === 'chi' ? 3 : needsSource(kind) && needsSource(old.kind) ? old.from : null
  draft.value = { kind, tiles:[], from }
  const previous = take.value
  take.value = []
  if (previous.length || anchor.value !== undefined) {
    const next = matching.value.find(o => previous.length && previous.every(i => o.indices.includes(i)))
    if (next) choose(next)
    else if (matching.value.length === 1) choose(matching.value[0])
  } else if (old.kind !== 'chi' && kind !== 'chi' && old.tiles.length) {
    draft.value.tiles = repeatedTiles(kind, old.tiles.find(t => t[0] === '0') ?? old.tiles[0], props.rules.red)
  }
}
function choose(option: RackSet) {
  draft.value.tiles = [...option.tiles]
  take.value = option.indices
}
function put(t: Code) {
  if (panel.value === 'melds' && draft.value.kind !== 'chi') {
    draft.value.tiles = repeatedTiles(draft.value.kind, t, props.rules.red)
  } else if (selected.value.length < max.value) selected.value.push(t)
}
function clear() {
  selected.value.splice(0)
  take.value = []
}
function drop(i: number) {
  if (panel.value === 'melds' && (take.value.length || draft.value.kind !== 'chi')) clear()
  else selected.value.splice(i,1)
}
const max = computed(() => panel.value === 'melds' ? meldSize(draft.value.kind) : 5)
const selected = computed(() => panel.value === 'melds' ? draft.value.tiles : faces.value)
function apply() {
  if (!panel.value) return
  if (panel.value === 'melds') {
    if (!valid.value) return
    if (!props.fixedRules) props.rules.pao = pao.value
    emit('take', take.value)
    if (editing.value < 0) props.hand.melds.push(draft.value)
    else props.hand.melds[editing.value] = draft.value
  } else props.hand[panel.value] = faces.value
  panel.value = undefined
}
function restore() {
  const [meld] = props.hand.melds.splice(editing.value,1)
  emit('restore', meld.tiles)
  panel.value = undefined
}
function openRow(row: 'indicators'|'ura') {
  emit('open')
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
        {{ m.from ? ['','下家','对家','上家'][m.from] : rules.pao && needsSource(m.kind) ? '补来源' : '' }}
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
        <button v-for="(name,k) of kinds" :key="k" :aria-pressed="draft.kind === k"
          :disabled="!available(k)"
          @click="change(k)">{{ name }}</button>
      </div>
      <div class="line" v-if="needsSource(draft.kind)">
        <label v-if="!fixedRules"><input type="checkbox" v-model="pao">包牌</label>
        <small v-else>{{ pao ? '本桌开启包牌' : '本桌关闭包牌' }}</small>
        <select aria-label="副露来源" v-model="draft.from">
          <option :value="null">{{ pao ? '选择来源（必填）' : '来源（选填）' }}</option><option :value="3">上家</option>
          <option :value="2">对家</option><option :value="1">下家</option>
        </select>
      </div>
      <p v-if="hand.riichi">立直后只能暗杠，请自行核对开杠时机和听牌。</p>
      <div class="rack-sets" v-if="matching.length">
        <p>从手牌选择{{ anchor !== undefined ? '含第 '+(anchor+1)+' 张的组合' : '' }}，确认后移出对应的牌。</p>
        <div class="wrap">
          <button v-for="o of matching" :key="o.tiles.join()" class="meld"
            :aria-pressed="take === o.indices" :aria-label="'从手牌'+kinds[draft.kind]+o.tiles.map(label).join('')"
            @click="choose(o)">
            <Tile v-for="(t,j) of o.tiles" :key="j" :tile="t" />
            <small v-if="o.indices.length < o.tiles.length">补 1 张</small>
          </button>
        </div>
      </div>
      <p v-else-if="!manual">没有可用的组合。和牌张及待核对的牌不会移出，请检查手牌。</p>
      <p v-if="manual && !take.length">
        {{ matching.length ? '也可从牌库另录。' : '' }}{{ draft.kind === 'chi' ? '吃固定来自上家。先点吃进的牌，再选同花色的另两张。' : '点一张即可成组。' }}
        {{ rules.red && draft.kind === 'pon' ? '碰里有赤五时，请点赤五。' : '' }}
      </p>
      <p v-if="draft.kind === 'addedKan'">加杠沿用原碰的顺序和来源。已录入碰时，直接点原组改成加杠。</p>
    </template>
    <p v-else>点选翻开的{{ rows[panel] }}，含杠指示牌。右侧显示对应的宝牌。</p>
    <div v-if="panel !== 'melds' || !take.length" class="line">
      <div class="meld">
        <button v-for="(t,i) of selected" :key="i" @click="drop(i)" :aria-label="'移除'+label(t)"><Tile :tile="t" /></button>
        <small>{{ selected.length }} / {{ max }}</small>
      </div>
      <span v-if="panel !== 'melds'">{{ selected.map(t => label(dora(t))).join('、') }}</span>
      <button class="link" @click="clear">清空</button>
    </div>
    <Palette v-if="panel !== 'melds' || (manual && !take.length)" :red="rules.red" @pick="put"/>
    <p class="alert" v-if="panel === 'melds' && selected.length === max && !valid">
      {{ needsSource(draft.kind) && pao && !draft.from ? '已开启包牌，请选择来源。' : '吃牌须为同花色顺子，请检查组合。' }}
    </p>
    <div class="line">
      <button v-if="panel === 'melds' && take.length && manual" class="link" @click="clear">改从牌库录入</button>
      <button v-if="panel === 'melds' && editing >= 0" class="danger" @click="hand.melds.splice(editing,1); panel=undefined">删除本组</button>
      <button v-if="panel === 'melds' && editing >= 0 && hand.melds[editing].tiles.length <= targetSize(hand)+3-hand.tiles.length"
        @click="restore">放回手牌</button>
      <button class="primary grow" :disabled="panel === 'melds' && !valid" @click="apply">确定</button>
    </div>
  </Modal>
</template>
