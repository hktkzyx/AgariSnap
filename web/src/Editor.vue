<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import Capture from './Capture.vue'
import Groups from './Groups.vue'
import Result from './Result.vue'
import RulesPanel from './Rules.vue'
import Tile from './Tile.vue'
import Palette from './Palette.vue'
import type { Reading } from './recognition'
import { defaultRules, emptyHand, sample, score, targetSize, type Hand, type Rules } from './scoring'
import { isFive, label, normal, winds, type Tile as Code } from './tiles'

const props = withDefaults(defineProps<{
  initial?: Hand; rules?: Rules; names?: string[]; shared?: boolean; canAdd?: boolean
}>(), { names: () => winds.map(w => w+'家') })
const emit = defineEmits<{ save:[hand: Hand, another: boolean]; cancel:[] }>()
const h = reactive<Hand>(props.initial ? JSON.parse(JSON.stringify(props.initial)) : emptyHand())
const rules = reactive<Rules>(props.rules ? { ...props.rules } : defaultRules())
const target = computed(() => targetSize(h))
const preview = computed(() => score(h,rules))
const capture = ref<InstanceType<typeof Capture>>()
const photo = ref('')
const picked = ref<number>()
const insert = ref(false)
const addWin = ref(false)
const readings = ref<(Reading | undefined)[]>([])
const active = computed(() => {
  const item = picked.value === undefined ? undefined : readings.value[picked.value]
  return item?.candidates.length ? item : undefined
})
const flags = computed(() => readings.value.flatMap((t,i) => t?.flags.length ? [i+1] : []))
const alert = ref('')
const specialOptions = ref<HTMLDetailsElement>()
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

function pick(i?: number) {
  picked.value = i
  insert.value = false
  alert.value = ''
  addWin.value = false
}
function detected(data: Reading[]) {
  pick()
  readings.value = data
  h.tiles = data.map(t => t.candidates[0].tile)
  h.win = null
}
function changePhoto(src: string) {
  photo.value = src
  // Retrying or removing a photo cannot implicitly confirm the previous readings.
  // Keep their flags on the hand but do not present them against a different image.
  readings.value = readings.value.map(item => item && { ...item, candidates: [] })
  pick()
}
function put(t: Code) {
  const i = picked.value
  if (i !== undefined && !insert.value) {
    h.tiles[i] = t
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
    if (addWin.value) h.win = pos
    else if (h.win !== null && pos <= h.win) h.win++
  }
  pick()
}
function remove(i: number) {
  if (i < 0) return
  h.tiles.splice(i,1)
  readings.value.splice(i,1)
  if (h.win === i) h.win = null
  else if (h.win !== null && i < h.win) h.win--
  pick()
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
  emit('save',JSON.parse(JSON.stringify(h)),another)
}
async function jump() {
  if (preview.value.issue?.field === 'special' && specialOptions.value) specialOptions.value.open = true
  await nextTick()
  goTo(preview.value.issue?.field ?? 'result')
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
          <template v-if="picked === undefined">{{ h.win === null ? h.tiles.length ? '点一张手牌可修改或指定和牌张' : '拍一排手牌，或点下方牌库录入' : '和牌张 · '+label(h.tiles[h.win]) }}</template>
          <template v-else>第 {{ picked+1 }} 张 · {{ label(h.tiles[picked]) }} · {{ insert ? '选择要插入的牌' : '点牌库替换' }}</template>
        </div>
      </div>
      <div class="alert" v-if="flags.length">第 {{ flags.join('、') }} 张有分歧或置信度低，请逐张核对</div>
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
          <button class="primary" @click="setWin">设为和牌张</button>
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
      <Groups :hand="h" :rules="rules" :shared="!!shared" />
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
              <button v-for="(title,i) of ['未立直','立直','双立直']" :key="i" :aria-pressed="h.riichi===i" @click="h.riichi=i">{{ title }}</button>
            </div>
            <span v-else>{{ ['未立直','立直','双立直'][h.riichi] }} · 由牌桌记录</span>
          </div>
          <div class="line" v-if="!initial" id="round">
            <label>场风 <select v-model="h.wind"><option v-for="(w,i) of winds" :key="i" :value="i">{{ w }}</option></select></label>
            <label>本场 <input type="number" inputmode="numeric" min="0" max="99" v-model.number="h.honba"></label>
            <label>供托 <input type="number" inputmode="numeric" min="0" max="99" v-model.number="h.sticks"></label>
          </div>
        </div>
        <details ref="specialOptions">
          <summary>特殊和牌{{ !initial ? '与桌规' : '' }}</summary>
          <div class="line" id="special">
            <select v-model="h.special" aria-label="特殊和牌" :disabled="shared">
              <option value="">无特殊条件</option><option value="last">海底 / 河底</option>
              <option value="rinshan">岭上开花</option><option value="chankan">抢杠</option><option value="first">天和 / 地和</option>
            </select>
            <label><input type="checkbox" v-model="h.ippatsu" :disabled="!h.riichi">一发</label>
          </div>
          <RulesPanel v-if="!initial" :rules="rules" />
          <p>供托填写已经扣除的立直棒总数。包牌按副露来源和顺序计算。</p>
        </details>
      </section>
      <div id="result">
        <button v-if="preview.issue" class="prompt" @click="jump">{{ preview.issue.message }} <span>↑</span></button>
        <template v-else>
          <Result :hand="h" :result="preview.result" :names="names" />
          <p v-if="flags.length" class="alert">仍有 {{ flags.length }} 张待核对。点带问号的牌，从候选或牌库中确认。</p>
          <div class="wrap" v-if="initial">
            <button v-if="canAdd && h.method==='ron'" :disabled="!!flags.length" @click="submit(true)">＋ 另一家荣和</button>
            <button class="primary grow" :disabled="!!flags.length" @click="submit(false)">核对入账</button>
          </div>
          <button v-else class="wide" @click="reset()">完成，下一手</button>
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
