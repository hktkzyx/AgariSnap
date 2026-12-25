<script setup lang="ts">
import { onMounted, ref } from 'vue'
import Editor from './Editor.vue'
import Table from './Table.vue'
const mode = ref(location.hash === '#table' ? 'table' : 'single')
const offline = ref(!navigator.onLine)
const cached = ref(false)
const updateReady = ref(false)
function switchMode(tab:string) {
  mode.value = tab
  history.replaceState({},'',tab==='table'?'#table':'#single')
}
onMounted(() => {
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
      <img src="/mark.svg" alt="" width="43" height="43">
      <h1>一拍即和<small>AgariSnap</small></h1>
      <nav class="segments">
        <button :aria-pressed="mode==='single'" @click="switchMode('single')">单手算分</button>
        <button :aria-pressed="mode==='table'" @click="switchMode('table')">四人牌局</button>
      </nav>
      <small class="status" :class="{dim:offline}">{{ offline ? '离线 · 可手输' : cached ? '离线已就绪' : '本地算分' }}</small>
    </header>
    <p v-if="updateReady" class="notice" role="status">新版本已就绪。完成当前操作后，关闭所有一拍即和页面再重开。</p>
    <Editor v-if="mode==='single'" />
    <Table v-else/>
    <footer>四人日麻　·　照片仅供核对，请检查每张牌　·　牌局仅保存在本机</footer>
  </main>
</template>
