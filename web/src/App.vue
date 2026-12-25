<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import Editor from './Editor.vue'
import Table from './Table.vue'
import Guide from './Guide.vue'
import History from './History.vue'
import People from './People.vue'
import Stats from './Stats.vue'
import { feedbackConsent, feedbackStatus, startFeedback } from './feedback'
import { current, load, loadError, ready } from './library'
import { logFor } from './storage'

const tabs = { table:'本桌', history:'历史', people:'牌友', stats:'战绩' }
const logo = import.meta.env.BASE_URL + 'mark.svg'
type Tab = keyof typeof tabs
const initial = location.hash.slice(1)
const tab = ref<Tab>(Object.hasOwn(tabs,initial) ? initial as Tab : 'table')
const table = ref<InstanceType<typeof Table>>()
const trial = ref<InstanceType<typeof Editor>>()
const profile = ref('')
const live = computed(()=>current.value && !logFor(current.value.book).state.finished)
const showGuide = ref(false)
const single = ref(false)
const offline = ref(!navigator.onLine)
const cached = ref(false)
const updateReady = ref(false)

function switchTab(key:Tab, id='') {
  tab.value = key
  profile.value = id
  history.replaceState(null,'','#'+key)
  window.scrollTo(0,0)
}
let lastScroll=0
function openTrial() {
  lastScroll=window.scrollY
  history.pushState({ trial:true },'','#single')
  single.value=true
  window.scrollTo(0,0)
}
function closeTrial() {
  if (history.state?.trial) history.back()
  else {
    history.replaceState(null,'','#'+tab.value)
    restorePage()
  }
}
function restorePage() {
  showGuide.value=false
  single.value=location.hash==='#single'
  void nextTick(()=>window.scrollTo(0,single.value?0:lastScroll))
}
onMounted(() => {
  void load()
  if (initial==='single') {
    history.replaceState(null,'','#table')
    openTrial()
  }
  window.addEventListener('popstate',restorePage)
  window.addEventListener('keydown',event=>{
    if (event.key==='Escape' && single.value && !document.querySelector('dialog[open]')) closeTrial()
  })
  startFeedback()
  window.addEventListener('offline', () => offline.value = true)
  window.addEventListener('online', () => offline.value = false)
  navigator.serviceWorker?.ready.then(registration => {
    cached.value = true
    const watchWorker = () => {
      const worker = registration.installing
      if (registration.waiting) updateReady.value = true
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          updateReady.value = true
        }
      })
    }
    const check = () => {
      // Retain the working cache on a network or login failure. Never interrupt a hand.
      if (navigator.onLine && !registration.installing) {
        void registration.update().catch(() => {})
      }
    }
    watchWorker()
    registration.addEventListener('updatefound', watchWorker)
    window.addEventListener('online', check)
    check()
  })
})
</script>
<template>
  <main>
    <header>
      <template v-if="single">
        <button class="link back" @click="closeTrial">‹ 返回</button>
        <h2>单手算分</h2>
      </template>
      <template v-else>
        <img :src="logo" alt="" width="43" height="43">
        <h1>一拍即和<small>AgariSnap</small></h1>
        <button class="quick" @click="openTrial">
          <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><circle cx="12" cy="12" r="3.5"/><path d="M12 12h.1"/></svg>
          单手算分
        </button>
      </template>
      <button class="guide-button" title="役种、符数与分数速查" aria-label="日麻速查" aria-haspopup="dialog" @click="showGuide=true">
        <svg viewBox="0 0 24 24" class="icon" aria-hidden="true">
          <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M5.4 9l3.1.4m-3.1 3 3.1.4m7-3.4 3.1-.4m-3.1 3.8 3.1-.4"/>
        </svg>
      </button>
    </header>
    <Guide v-if="showGuide" :context="single?trial?.guide:tab==='table'?table?.guide:undefined" @close="showGuide=false"/>
    <p v-if="updateReady" class="notice" role="status">新版本已就绪。完成当前操作后，关闭所有一拍即和页面再重开。</p>
    <template v-if="single">
      <p class="trial-hint">仅供试算，不计入本桌和战绩。返回后清空。</p>
      <Editor ref="trial"/>
    </template>
    <div v-show="!single">
      <nav class="segments main-tabs" aria-label="主导航">
        <button v-for="(label,key) in tabs" :key="key" :aria-pressed="tab===key"
          :class="{ live:key==='table' && live }" @click="switchTab(key)">{{label}}</button>
      </nav>
      <p v-if="loadError" class="alert" role="alert">{{ loadError }}</p>
      <div v-else-if="!ready" class="panel">正在恢复牌局…</div>
      <template v-else>
        <Table v-if="tab==='table'" ref="table" @today="switchTab('stats')" @archive="switchTab('history')" />
        <History v-else-if="tab==='history'" @resume="switchTab('table')" @today="switchTab('stats')"/>
        <People v-else-if="tab==='people'" @profile="switchTab('stats',$event)"/>
        <Stats v-else :key="profile" :profile="profile" @people="switchTab('people')" @archive="switchTab('history')"/>
      </template>
    </div>
    <footer>
      <div v-if="!single && feedbackConsent && feedbackStatus" role="status">{{ feedbackStatus }}</div>
      <small class="status" :class="{dim:offline}">{{ offline ? '离线 · 可手输' : cached ? '离线已就绪' : '本地算分' }}</small>
      四人日麻　·　牌局仅保存在本机
    </footer>
  </main>
</template>
