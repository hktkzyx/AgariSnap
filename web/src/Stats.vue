<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { formatName, presetName, type Config } from './match'
import { games, numbers, people, signed } from './library'
import { daysAgo, eligible, inRange, performance, ruleKey, standings } from './stats'
import { when, type Game } from './storage'
import Modal from './Modal.vue'
import Record from './Record.vue'

const props=defineProps<{profile:string}>()
defineEmits<{people:[];archive:[]}>()
const id=ref(props.profile)
const period=ref(props.profile?'全部':'今天')
const from=ref(''), to=ref('')
const early=ref(false)
const key=ref('')
const sort=ref('合计 PT')
const groups=computed(()=>{
  const today=daysAgo(0)
  const start=period.value==='全部'?'':period.value==='自选'?from.value:period.value==='今天'?today:daysAgo(29)
  const end=period.value==='全部'?'':period.value==='自选'?to.value:today
  const map=new Map<string,Game[]>()
  for (const g of games.value) {
    if (!eligible(g,early.value) || !inRange(g,start,end)) continue
    const group=ruleKey(g.book.config)
    if (!map.has(group)) map.set(group,[])
    map.get(group)!.push(g)
  }
  return [...map].filter(([,list])=>!id.value || list.some(g=>g.playerIds.includes(id.value) ||
    g.playerIds.some((p,i)=>!p && g.book.id+':'+i===id.value)))
})
const group=computed(()=>groups.value.find(([k])=>k===key.value)??groups.value[0])
const matches=computed(()=>group.value?.[1]??[])
const config=computed(()=>matches.value[0]?.book.config)
const groupName=(c:Config)=>formatName(c.rounds)+' · '+presetName(c)
const gameName=(g:Game)=>when(g)+(g.startedAt?' · 第 '+numbers.value.get(g.book.id)+' 场':'')
const board=computed(()=>standings(matches.value,people.value).sort((a,b)=>
  sort.value==='平均顺位'?a.averageRank-b.averageRank:sort.value==='场均 PT'?b.mean-a.mean:b.pt-a.pt))
const row=computed(()=>board.value.find(r=>r.id===id.value))
const stats=computed(()=>row.value && performance(row.value))
type Played=ReturnType<typeof performance>['hands'][number]
const selected=shallowRef<{name:string;list:Played[]}>()
const limit=ref(50)
function show(name:string,list:Played[]) {
  limit.value=50
  selected.value={name,list}
}
const percent=(v:number|null)=>v===null?'—':v.toFixed(1)+'%'
const points=(v:number|null)=>v===null?'—':Math.round(v).toLocaleString('en-US')
function choose(next:string) {
  key.value=group.value?.[0]??''
  id.value=next
  window.scrollTo(0,0)
}
</script>
<template>
  <div class="page narrow">
    <div class="line">
      <button class="link" v-if="id" @click="profile?$emit('people'):choose('')">‹ 返回{{profile?'牌友':'战绩'}}</button>
      <h2 v-else>战绩</h2>
      <small v-if="config && groups.length===1">{{groupName(config)}}</small>
      <select v-else-if="groups.length" aria-label="选择桌规" :value="group?.[0]" @change="key=($event.target as HTMLSelectElement).value">
        <option v-for="([k,list],i) of groups" :key="k" :value="k">第 {{i+1}} 组 · {{groupName(list[0].book.config)}} · {{list.length}} 场</option>
      </select>
    </div>
    <div class="segments">
      <button v-for="item in ['今天','近 30 天','全部','自选']" :key="item" :aria-pressed="period===item" @click="period=item">{{item}}</button>
    </div>
    <div class="wrap dates" v-if="period==='自选'">
      <label>从 <input type="date" v-model="from"></label><label>到 <input type="date" v-model="to"></label>
    </div>
    <label><input type="checkbox" v-model="early">包含提前终局</label>
    <details v-if="config && groups.length>1">
      <summary>不同桌规分组统计 · 本组规则</summary>
      <p>{{config.start}} 起 · {{config.target}} 返 · 头名奖励 {{config.oka}} · 顺位马 {{config.uma.join(' / ')}}</p>
      <p>{{config.rules.red?'有赤五':'无赤五'}} · {{config.rules.openTanyao?'允许食断':'禁止食断'}} · {{config.rules.pao?'开启包牌':'关闭包牌'}} · {{config.rules.allowNoYaku?'允许无役':'禁止无役'}}</p>
      <p>最近一场 {{when(matches[0])}}</p>
    </details>
    <section class="panel empty" v-if="!board.length">
      <h3>{{id?people.find(p=>p.id===id)?.name:''}} 暂无符合条件的战绩</h3>
      <p>只统计已结算且有和牌或荒牌流局的正式场。旧记录可到历史补日期和牌友。</p>
      <button class="link" @click="$emit('archive')">查看牌局历史　›</button>
    </section>
    <template v-else-if="row && stats">
      <section class="panel list">
        <div class="stat-hero">
          <div class="line"><h2>{{row.name}}</h2><span>{{row.results.length}} 场　{{stats.hands.length}} 局</span></div>
          <div class="stat-values">
            <div>总 PT<strong>{{signed(row.pt)}}</strong></div>
            <div>场均 PT<strong>{{signed(row.mean,2)}}</strong></div>
            <div>平均顺位<strong>{{row.averageRank.toFixed(2)}}</strong></div>
          </div>
        </div>
        <div class="four-grid placements">
          <div v-for="n in 4" :key="n"><small>{{n}} 位</small>
            <b>{{row.results.filter(r=>r.rank===n).length}} 场</b>
            <small>{{percent(row.results.filter(r=>r.rank===n).length/row.results.length*100)}}</small>
          </div>
        </div>
      </section>
      <p v-if="row.guest">临时玩家仅统计本场。可在历史的「日期与牌友」中绑定档案。</p>
      <div class="line"><h3>技术指标</h3><small>点指标查看对应局</small></div>
      <div class="metrics">
        <button v-for="r in stats.rates" :key="r.name" @click="show(r.name,r.matches)">
          {{r.name}}<strong>{{percent(r.value)}}</strong>
          <span class="meter"><i :style="{width:(r.value??0)+'%'}"></i></span>
          <small>{{r.matches.length}} / {{r.total}} 局</small>
        </button>
        <button @click="show('平均和牌打点',stats.wins)">平均和牌打点<strong>{{points(stats.averageWin)}}</strong><small>不含本场和供托</small></button>
        <button @click="show('平均放铳损失',stats.losses)">平均放铳损失<strong>{{points(stats.averageLoss)}}</strong><small>含本场，不含立直扣款</small></button>
      </div>
      <template v-if="stats.yaku.length">
        <h3>常见役种与宝牌</h3>
        <section class="panel list">
          <button class="line result-row" v-for="y in stats.yaku" :key="y.name" @click="show(y.name,y.matches)">
            {{y.name}}<small>{{y.matches.length}} / {{y.total}} 手　{{percent(y.value)}} ›</small>
          </button>
        </section>
      </template>
      <h3>参赛记录</h3>
      <section class="panel list">
        <button class="line result-row" v-for="r in row.results" :key="r.game.book.id" @click="show(gameName(r.game),stats.hands.filter(h=>h.game===r.game))">
          <span>{{gameName(r.game)}}</span><small>{{r.rank}} 位　{{signed(r.pt)}} PT　›</small>
        </button>
      </section>
    </template>
    <template v-else>
      <div class="line">
        <select v-model="sort" aria-label="排行依据"><option>合计 PT</option><option>场均 PT</option><option>平均顺位</option></select>
        <small>{{matches.length}} 场 · {{board.length}} 位牌友</small>
      </div>
      <div class="panel list">
        <button class="person-row result-row" v-for="(r,i) in board" :key="r.id" @click="choose(r.id)">
          <small>{{i+1}}</small>
          <span class="grow">{{r.name}}<small v-if="r.guest">临时 · {{gameName(r.results[0].game)}}</small>
            <small>{{r.results.length}} 场 · 平均顺位 {{r.averageRank.toFixed(2)}}</small></span>
          <span class="stat-pt" :class="r.pt<0?'negative':'positive'">{{signed(r.pt)}}<small>场均 {{signed(r.mean,2)}}</small></span>›
        </button>
      </div>
      <p>点牌友看技术指标。临时玩家按场分别统计，可在历史中补绑。并列名次按各场同分规则计算。</p>
    </template>
    <Modal v-if="selected" :title="selected.name" @close="selected=undefined">
      <p>{{row?.name}} · {{selected.list.length}} 局</p>
      <div v-for="h in selected.list.slice(0,limit)" :key="h.game.book.id+':'+h.line.id">
        <small>{{gameName(h.game)}} · {{h.line.before.honba}} 本场</small>
        <Record :line="h.line" :names="h.game.book.config.names"/>
      </div>
      <button v-if="limit<selected.list.length" @click="limit+=50">显示更多</button>
    </Modal>
  </div>
</template>
