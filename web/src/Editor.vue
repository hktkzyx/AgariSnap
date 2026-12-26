<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import Capture from './Capture.vue'
import Groups from './Groups.vue'
import Result from './Result.vue'
import RulesPanel from './Rules.vue'
import Tile from './Tile.vue'
import Palette from './Palette.vue'
import type { Reading, Reply } from './recognition'
import { Corrections, type Feedback } from './corrections'
import { enqueueFeedback, feedbackConsent } from './feedback'
import { service } from './service'
import { defaultRules, emptyHand, meldSize, sample, score, targetSize, type Hand, type Rules } from './scoring'
import { isFive, label, normal, winds, type Tile as Code } from './tiles'

const props = withDefaults(defineProps<{
  initial?: Hand; rules?: Rules; names?: string[]; shared?: boolean; canAdd?: boolean
}>(), { names: () => winds.map(w => w+'家') })
const emit = defineEmits<{ save:[hand: Hand, another: boolean, sample?: Feedback]; cancel:[] }>()
const h = reactive<Hand>(props.initial ? JSON.parse(JSON.stringify(props.initial)) : emptyHand())
const rules = reactive<Rules>(props.rules ? { ...props.rules } : defaultRules())
const target = computed(() => targetSize(h))
const preview = computed(() => score(h,rules,0,props.initial))
defineExpose({ guide: computed(() => ({
  rules, dealer:h.winner === 0, tsumo:h.method === 'tsumo', result:preview.value.result,
})) })
const capture = ref<InstanceType<typeof Capture>>()
const groups = ref<InstanceType<typeof Groups>>()
const photo = ref('')
const picked = ref<number>()
const insert = ref(false)
const addWin = ref(false)
const readings = ref<(Reading | undefined)[]>([])
let corrections: Corrections | undefined
watch(feedbackConsent, () => { corrections = undefined })
const active = computed(() => {
  const item = picked.value === undefined ? undefined : readings.value[picked.value]
  return item?.candidates.length ? item : undefined
})
const confirmTile = computed(() => {
  const item = active.value
  if (!item?.flags.length || insert.value) return
  const tile = item.candidates[0].tile
  if (tile !== 'unknown') return tile
})
const flags = computed(() => readings.value.flatMap((t,i) => t?.flags.length ? [i] : []))
const openHand = computed(() => h.melds.some(m => m.kind !== 'closedKan'))
const situational = computed(() => {
  const choices: { key: Hand['special']; name: string }[] = []
  if (h.method === 'ron') {
    choices.push({ key:'last', name:'河底捞鱼' }, { key:'chankan', name:'抢杠' })
  } else if (h.method === 'tsumo') {
    choices.push({ key:'last', name:'海底摸月' })
    if (h.melds.some(m => meldSize(m.kind) === 4)) choices.push({ key:'rinshan', name:'岭上开花' })
    if (!h.riichi && !h.melds.length && h.indicators.length <= 1) {
      choices.push({ key:'first', name:h.winner === 0 ? '天和' : '地和' })
    }
  }
  return choices
})
const alert = ref('')
const ruleOptions = ref<HTMLDetailsElement>()
const focus = computed(() => active.value?.box)
const zoom = computed(() => {
  if (!focus.value) return
  const [x,y,r,b] = focus.value
  const w = r-x, height = b-y
  return {
    backgroundImage: 'url(' + photo.value + ')',
    backgroundSize: 100/w + '% ' + 100/height+'%',
    backgroundPosition: (100*x/(1-w)||0)+'% '+(100*y/(1-height)||0)+'%',
  }
})
watch(() => h.riichi, v => { if (!v) { h.ura = []; h.ippatsu = false } })
watch(() => rules.ura,v => { if (!v) h.ura = [] })
watch(() => h.winner,v => { if (v === h.loser) h.loser = null })
watch(() => h.method,v => { if (v === 'tsumo') h.loser = null })
watch(situational, options => {
  if (!options.some(o => o.key === h.special)) h.special = ''
})
watch(() => h.special, v => { if (v === 'rinshan') h.ippatsu = false })

function pick(i?: number) {
  picked.value = i
  insert.value = false
  alert.value = ''
  addWin.value = false
}
function detected(data: Reply, image: Blob, consent: string) {
  pick()
  corrections = consent && consent === feedbackConsent.value ? new Corrections(data,image,consent) : undefined
  // The editor clears flags as the user reviews tiles. Keep the original reply intact.
  readings.value = data.tiles.map(t => ({ ...t }))
  h.tiles = data.tiles.map(t => t.candidates[0].tile)
  h.win = null
}
function changePhoto(src: string) {
  photo.value = src
  corrections = undefined
  // Retrying or removing a photo cannot implicitly confirm the previous readings.
  // Keep their flags on the hand but do not present them against a different image.
  readings.value = readings.value.map(item => item && { ...item, candidates: [] })
  pick()
}
function put(t: Code, fromMeld = false) {
  const i = picked.value
  if (i !== undefined && !insert.value) {
    h.tiles[i] = t
    corrections?.replace(i,t)
    const item = readings.value[i]
    if (item) item.flags = []
  } else {
    if (h.tiles.length >= target.value) {
      alert.value = '手牌已满，请点选牌面替换、删除或设为和牌张'
      return
    }
    const pos = i ?? h.tiles.length
    h.tiles.splice(pos,0,t)
    readings.value.splice(pos,0,undefined)
    corrections?.insert(pos,addWin.value || fromMeld)
    if (addWin.value) h.win = pos
    else if (h.win !== null && pos <= h.win) h.win++
  }
  pick()
}
function remove(i: number, toMeld = false) {
  if (i < 0) return
  h.tiles.splice(i,1)
  readings.value.splice(i,1)
  corrections?.remove(i,toMeld)
  if (h.win === i) h.win = null
  else if (h.win !== null && i < h.win) h.win--
  pick()
}
function takeSet(indices: number[]) {
  pick()
  // Remove right to left so the photo candidates and the winning index move together.
  for (const i of [...indices].sort((a,b) => b-a)) remove(i,true)
}
function restoreSet(tiles: Code[]) {
  pick()
  for (const tile of tiles) put(tile,true)
}
function setWin() {
  if (picked.value !== undefined) h.win = picked.value
  pick()
}
function toggleRed() {
  const t = h.tiles[picked.value!]
  if (t !== 'unknown') put((t[0] === '0' ? normal(t) : '0'+t[1]) as Code)
}
function reset(demo = false) {
  capture.value?.clear()
  pick()
  readings.value = []
  Object.assign(h, props.initial ? JSON.parse(JSON.stringify(props.initial)) : demo ? sample() : emptyHand())
}
function goTo(id: string) {
  const el = document.getElementById(id)
  el?.scrollIntoView({ block:'center',behavior:'smooth' })
  el?.animate([{outline:'3px solid #de9b39'},{outline:'3px solid transparent'}],{ duration:1300 })
}
function submit(another: boolean) {
  if (!preview.value.result || flags.value.length) return
  capture.value?.cancel()
  emit('save',JSON.parse(JSON.stringify(h)),another,corrections?.finish(h.tiles,h.win))
}
function finish() {
  if (!preview.value.result) return
  void enqueueFeedback(corrections?.finish(h.tiles,h.win))
  reset()
}
function jump() {
  const field = preview.value.issue?.field
  if (field === 'rules' && ruleOptions.value) ruleOptions.value.open = true
  goTo(field ?? 'result')
}
</script>

<template>
  <div class="workspace">
    <section class="panel editor">
      <div class="line">
        <h2>{{ initial ? names[h.winner]+' · 和牌' : '我的手牌' }} <small>{{ h.tiles.length }} / {{ target }}</small></h2>
        <div class="wrap">
          <button v-if="!initial && !h.tiles.length" class="link" @click="reset(true)">试用示例</button>
          <button v-if="initial" class="link" @click="$emit('cancel')">返回牌桌</button>
          <button class="link" @click="reset()">清空</button>
        </div>
      </div>
      <Capture ref="capture" :hand="h" :focus="focus" @detected="detected"
        @photo="changePhoto" />
      <div id="tiles" class="rack">
        <div class="rack-tiles">
          <button v-for="(tile,i) of h.tiles" :key="i" :class="{won:h.win===i, active:picked===i, flagged:readings[i]?.flags.length}"
            :aria-label="'第'+(i+1)+'张'+label(tile)" @click="pick(i === picked ? undefined : i)">
            <Tile :tile="tile" />
            <sup v-if="readings[i]?.flags.length">?</sup>
            <sup v-if="i === h.win" class="tag">和</sup>
          </button>
          <i v-for="i in Math.max(0,target-h.tiles.length)" :key="'space'+i"></i>
        </div>
        <div class="rack-hint" id="win">
          <template v-if="picked === undefined">{{ h.win === null ? h.tiles.length ? '点手牌可修改、转为副露或指定和牌张' : service ? '拍一排手牌，或点下方牌库录入' : '点下方牌库录入手牌' : '和牌张 · '+label(h.tiles[h.win]) }}</template>
          <template v-else>第 {{ picked+1 }} 张 · {{ label(h.tiles[picked]) }} · {{ insert ? '选择要插入的牌' : '点牌库替换' }}</template>
        </div>
      </div>
      <div class="alert" v-if="flags.length">第 {{ flags.map(i => i+1).join('、') }} 张有分歧或置信度低，点带问号的牌逐张核对</div>
      <div class="selection" v-if="picked !== undefined">
        <div class="wrap" v-if="active && photo">
          <div class="zoom" :style="zoom" aria-label="局部放大"></div>
          <template v-for="c of active.candidates" :key="c.tile">
            <button v-if="c.tile !== 'unknown'" class="meld" :aria-label="'候选'+label(c.tile)" @click="put(c.tile)">
              <Tile :tile="c.tile" />{{ label(c.tile) }} {{ Math.round(c.score*100) }}%
            </button>
          </template>
        </div>
        <div class="wrap">
          <button v-if="confirmTile" class="primary" @click="put(confirmTile)">识别正确</button>
          <button :class="{ primary: !confirmTile }" @click="setWin">设为和牌张</button>
          <button v-if="groups?.canPick" @click="groups.openPicked()">转为吃碰杠</button>
          <button v-if="rules.red && isFive(h.tiles[picked])" @click="toggleRed">切换赤五</button>
          <button v-if="h.tiles.length < target" :aria-pressed="insert" @click="insert=!insert">前插</button>
          <button class="danger" @click="remove(picked)">删除</button>
          <button class="link" @click="pick()">取消</button>
        </div>
      </div>
      <p v-if="alert" class="alert">{{ alert }}</p>
      <Palette :red="rules.red" @pick="put">
        <template #back>
          <button class="backspace" :disabled="!h.tiles.length" aria-label="退一张" @click="remove(h.tiles.length-1)">
            <svg class="icon" viewBox="0 0 24 24"><path d="m2 12 6-8h13v16H8zM11 9l6 6m0-6-6 6"/></svg>
          </button>
        </template>
        <button v-if="h.tiles.length < target && picked === undefined" class="add-win" :aria-pressed="addWin" @click="addWin = !addWin">
          {{ addWin ? '请点和牌张' : '＋ 补和牌张' }}
        </button>
      </Palette>
      <Groups ref="groups" :hand="h" :rules="rules" :shared="!!shared" :fixed-rules="!!initial"
        :blocked="flags" :picked="picked" @take="takeSet" @restore="restoreSet" @open="capture?.cancel()" />
    </section>

    <div class="side">
      <section class="panel conditions">
        <div class="line"><h2>和牌与局况</h2>
          <small>{{ winds[h.wind] }}场 · {{ h.honba }} 本场 · {{ h.sticks }} 供托</small>
        </div>
        <div class="fields">
          <div class="line"><b>和牌者</b>
            <div class="segments" v-if="!initial"><button v-for="(w,i) of winds" :key="i" :aria-pressed="i===h.winner" @click="h.winner=i">{{ w }}家</button></div>
            <span v-else>{{ names[h.winner] }} · {{ winds[h.winner] }}家</span>
          </div>
          <div class="line" id="method"><b>方式</b>
            <div class="segments"><button :disabled="shared" :aria-pressed="h.method==='ron'" @click="h.method='ron'">荣和</button>
              <button :disabled="shared" :aria-pressed="h.method==='tsumo'" @click="h.method='tsumo'">自摸</button></div>
          </div>
          <div class="line" v-if="h.method === 'ron'" id="loser"><b>放铳者</b>
            <div class="segments">
              <template v-for="(name,i) of names" :key="i">
                <button v-if="i!==h.winner" :disabled="shared" :aria-pressed="h.loser===i" @click="h.loser=i">{{ name }}</button>
              </template>
            </div>
          </div>
          <div class="line"><b>立直</b>
            <div class="segments" v-if="!initial">
              <button v-for="(title,i) of ['未立直','立直','双立直']" :key="i" :aria-pressed="h.riichi===i"
                :disabled="openHand && i > 0" @click="h.riichi=i">{{ title }}</button>
            </div>
            <span v-else>{{ ['未立直','立直','双立直'][h.riichi] }} · 由牌桌记录</span>
          </div>
          <div id="special" class="wrap yaku-options" v-if="h.riichi || situational.length || h.special">
            <label v-if="h.riichi" :class="{checked:h.ippatsu}">
              <input type="checkbox" v-model="h.ippatsu" :disabled="h.special==='rinshan'">一发
            </label>
            <template v-for="o in situational" :key="o.key">
              <button v-if="!shared || h.special === o.key" :disabled="shared" :aria-pressed="h.special===o.key"
                @click="h.special = h.special === o.key ? '' : o.key">{{ o.name }}</button>
            </template>
          </div>
          <div class="line" v-if="!initial" id="round">
            <label>场风 <select v-model="h.wind"><option v-for="(w,i) of winds" :key="i" :value="i">{{ w }}</option></select></label>
            <label>本场 <input type="number" inputmode="numeric" min="0" max="99" v-model.number="h.honba"></label>
            <label>供托 <input type="number" inputmode="numeric" min="0" max="99" v-model.number="h.sticks"></label>
          </div>
        </div>
        <details id="rules" ref="ruleOptions">
          <summary>桌规</summary>
          <RulesPanel v-if="!initial" :rules="rules" />
          <p v-else>{{ rules.allowNoYaku ? '本桌允许无役，自动按 0 番 30 符结算。' : '本桌不允许无役。开桌时可在「算分规则」中设置。' }}</p>
          <p>供托填写已经扣除的立直棒总数。{{ rules.pao ? '已开启包牌，请按鸣牌顺序录入碰杠并选择来源。' : '已关闭包牌，碰杠来源可留空。' }}</p>
        </details>
      </section>
      <div id="result">
        <button v-if="preview.issue" class="prompt" @click="jump">{{ preview.issue.message }} <span>↑</span></button>
        <template v-else>
          <Result :hand="h" :result="preview.result" :names="names" />
          <p v-if="flags.length" class="alert">仍有 {{ flags.length }} 张待核对。点带问号的牌，选「识别正确」或从候选、牌库中改牌。</p>
          <div class="wrap" v-if="initial">
            <button v-if="canAdd && h.method==='ron'" :disabled="!!flags.length" @click="submit(true)">＋ 另一家荣和</button>
            <button class="primary grow" :disabled="!!flags.length" @click="submit(false)">核对入账</button>
          </div>
          <button v-else class="wide" @click="finish">完成，下一手</button>
        </template>
      </div>
    </div>
    <button class="jump" @click="jump">
      <template v-if="preview.issue">{{ preview.issue.message }}</template>
      <template v-else>支付预览 · {{ preview.result.points.toLocaleString('en-US') }} 点</template>
      <span>↗</span>
    </button>
  </div>
</template>
