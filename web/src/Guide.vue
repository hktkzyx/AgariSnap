<script setup lang="ts">
import { computed, ref } from 'vue'
import { fuRows, limits, referencePoints, yakuGroups, type GuideContext } from './guide'
import { defaultRules } from './scoring'
import Modal from './Modal.vue'

const props = defineProps<{ context?: GuideContext }>()
defineEmits<{ close: [] }>()
const rules = props.context?.rules ?? defaultRules()
const tabs = ['役种说明', '如何算符', '分数速查表']
const tab = ref(0)
const query = ref('')
const dealer = ref(!!props.context?.dealer)
const tsumo = ref(!!props.context?.tsumo)
const kiriage = ref(rules.kiriage)
const normalize = (value: string) => value.replace(/\s/g, '')
const groups = computed(() => yakuGroups(rules).map(g => ({
  title:g.title, rows:g.rows.filter(row => normalize(g.title + row.join('')).includes(normalize(query.value))),
})).filter(g => g.rows.length))
const points = (fu: number, han: number) => referencePoints(fu, han, dealer.value, tsumo.value, kiriage.value)
const current = computed(() => dealer.value === props.context?.dealer && tsumo.value === props.context?.tsumo &&
  kiriage.value === rules.kiriage ? props.context?.result : undefined)
</script>
<template>
  <Modal title="日麻速查" @close="$emit('close')">
    <div class="segments guide-tabs">
      <button v-for="(title,i) of tabs" :key="i" :aria-pressed="tab===i" @click="tab=i">{{ title }}</button>
    </div>
    <input v-if="tab===0" type="search" v-model="query" placeholder="搜索役名、番数或条件" aria-label="搜索役种">
    <div class="guide-options" v-if="tab===2">
      <div class="segments">
        <button :aria-pressed="!dealer" @click="dealer=false">子家</button>
        <button :aria-pressed="dealer" @click="dealer=true">庄家</button>
      </div>
      <div class="segments">
        <button :aria-pressed="!tsumo" @click="tsumo=false">荣和</button>
        <button :aria-pressed="tsumo" @click="tsumo=true">自摸</button>
      </div>
    </div>
    <div class="guide-body" :key="tab + query" tabindex="0">
      <template v-if="tab===0">
        <p v-if="!groups.length">没有匹配项。试试「门清」「顺子」或「役满」。</p>
        <section v-for="g of groups" :key="g.title">
          <h3>{{ g.title }}</h3>
          <dl>
            <div v-for="[name,description] of g.rows" :key="name">
              <dt>{{ name }}</dt><dd>{{ description }}</dd>
            </div>
          </dl>
        </section>
      </template>
      <template v-else-if="tab===1">
        <h3>先看固定符</h3>
        <p>七对子固定 25 符，平和自摸 20 符，平和荣和 30 符。其余普通牌型按下方相加，最后向上取到整十。役满不用算符。</p>
        <h3>从 20 符开始</h3>
        <dl>
          <div><dt>和牌方式</dt><dd>门清荣和加 10，普通自摸加 2，副露荣和不加。</dd></div>
          <div><dt>雀头</dt><dd>三元牌、自风、场风各加 2。自风与场风相同时加 4，其余为 0。</dd></div>
          <div><dt>听牌方式</dt><dd>单骑等雀头、嵌张（如 46 等 5）、边张（12 等 3 或 89 等 7）加 2。两面、双碰不加。</dd></div>
        </dl>
        <h3>逐组加符</h3>
        <table aria-label="刻子和杠的符数">
          <thead><tr><th>牌种</th><th>明刻</th><th>暗刻</th><th>明杠</th><th>暗杠</th></tr></thead>
          <tbody>
            <tr><th>2 至 8</th><td>2</td><td>4</td><td>8</td><td>16</td></tr>
            <tr><th>一九字牌</th><td>4</td><td>8</td><td>16</td><td>32</td></tr>
          </tbody>
        </table>
        <p>顺子 0 符。荣和补成的刻子按明刻算，手牌仍可门清。加杠按明杠算。副露荣和若只有底符，按 30 符算。</p>
        <h3>试算一手</h3>
        <p>门清荣和，四组顺子，雀头为八筒，二四万嵌张和三万。20 底符 + 10 门清荣和 + 2 嵌张 = 32 符，进到 40 符。</p>
      </template>
      <template v-else>
        <div class="line">
          <b>{{ dealer ? '庄家' : '子家' }}{{ tsumo ? '自摸' : '荣和' }}</b>
          <label><input type="checkbox" v-model="kiriage">切上满贯（仅速查）</label>
        </div>
        <p v-if="!tsumo">放铳者支付表内点数。每本场另付 300 点。</p>
        <p v-else-if="dealer">三位子家各付表内点数。每本场各加 100 点。</p>
        <p v-else>上排为两位子家各付，下排为<b>庄家付</b>。每本场各加 100 点。</p>
        <table class="scores" aria-label="番符点数">
          <thead><tr><th>符</th><th v-for="han in 4" :key="han">{{ han }} 番</th></tr></thead>
          <tbody>
            <tr v-for="fu of fuRows" :key="fu">
              <th>{{ fu }}</th>
              <td v-for="han in 4" :key="han" :class="{ here:current?.fu===fu && current.han===han }">
                <span v-for="(n,i) of points(fu,han)" :key="i">{{ n }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p>横线表示该组合不成立。切上满贯将 3 番 60 符、4 番 30 符升至满贯。</p>
        <table aria-label="满贯及以上">
          <thead><tr><th>等级</th><th>番数</th><th>支付点数</th></tr></thead>
          <tbody>
            <tr v-for="limit in limits" :key="limit.han">
              <th>{{ limit.name }}</th><td>{{ limit.range }}</td>
              <td><span v-for="(n,i) of points(30,limit.han)" :key="i">{{ n }}</span></td>
            </tr>
          </tbody>
        </table>
        <p>多倍役满按倍数支付。表内未计包牌、本场及供托，和牌者另收每根供托 1,000 点。</p>
        <p v-if="rules.allowNoYaku">本桌无役按 0 番 30 符结算。{{ dealer ? '庄家荣和 800，自摸每家 300。' : '子家荣和 500，自摸子家各 200、庄家 300。' }}</p>
      </template>
    </div>
  </Modal>
</template>
<style scoped>
.guide-tabs button { padding-inline:2px }
input[type=search] {
  border:1px solid #ccd8ce; border-radius:10px; padding:9px 12px; background:white; min-width:0; width:100%; font-size:16px
}
.guide-options { display:grid; grid-template-columns:1fr 1fr; gap:8px }
.guide-body { height:clamp(145px, 88dvh - 215px, 570px); overflow:auto; overscroll-behavior:contain; font-size:14px }
.guide-body p { font-size:14px; margin:9px 0; color:#475f56 }
h3 { font-size:14px; background:#e8f1eb; color:var(--green); border-radius:8px; padding:6px 10px; margin:14px 0 6px }
section:first-child h3,.guide-body > h3:first-child,dl,dd { margin:0 }
dl > div { display:grid; grid-template-columns:4.5em 1fr; gap:9px; padding:10px 2px; border-bottom:1px solid var(--line) }
dt { font-weight:650 }
dd { color:#475f56 }
table { border-spacing:0; width:100%; text-align:center; font-size:13px; margin-top:10px }
th,td { padding:6px 2px; border-bottom:1px solid var(--line) }
thead th { background:var(--green); color:white; font-weight:500 }
thead th:first-child { border-top-left-radius:7px }
thead th:last-child { border-top-right-radius:7px }
tbody tr:nth-child(even) { background:#f2f5ed }
td span { display:block }
td span + span,.guide-body p b { font-weight:700; color:var(--green) }
.scores thead th { position:sticky; top:0 }
.scores td { width:21% }
.scores td:empty::before { content:'—'; color:#94a39a }
td.here { color:#694413; font-weight:700; background:#ffedc0 }
</style>
