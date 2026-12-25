<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import Modal from './Modal.vue'
import { checkService } from './recognition'
import { feedbackConsent, setFeedback } from './feedback'
import { customService, saveService, service } from './service'

const open = ref(false)
const address = ref('')
const useLogin = ref(false)
const checking = ref(false)
const message = ref('')
const error = ref('')
let pending: AbortController | undefined

const draft = computed(() => {
  try { return customService(address.value, useLogin.value) }
  catch { return undefined }
})
function reset() {
  pending?.abort()
  pending = undefined
  checking.value = false
  error.value = message.value = ''
}
watch([address, useLogin, open], reset, { flush:'sync' })
watch(service, () => open.value = false)
onBeforeUnmount(reset)

function show() {
  address.value = service.value?.base ?? ''
  useLogin.value = service.value?.useLogin ?? false
  open.value = true
}
function validate() {
  const target = draft.value
  if (!target) error.value = '请填写 HTTPS 地址，不含账号、密码、参数或片段'
  return target
}
async function check() {
  reset()
  const target = validate()
  if (!target) return
  checking.value = true
  const controller = pending = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8500)
  try {
    await checkService(target, controller.signal)
    if (pending === controller) message.value = '连接成功，识别服务已就绪'
  } catch (cause) {
    if (pending !== controller) return
    error.value = controller.signal.aborted ? '连接超时，请重试' :
      cause instanceof TypeError ? '无法连接，请检查网络、登录状态和服务端跨域设置' :
      (cause as Error).message
  } finally {
    clearTimeout(timer)
    if (pending === controller) {
      pending = undefined
      checking.value = false
    }
  }
}
function save(remove = false) {
  reset()
  const target = remove ? undefined : validate()
  if (!remove && !target) return
  if (feedbackConsent.value && target?.base !== service.value?.base) {
    if (!window.confirm('更换或移除服务会关闭纠错收集，并清空本机待传样本。确定继续？')) return
    if (!setFeedback(false)) {
      error.value = '未能关闭纠错收集，服务保持不变'
      return
    }
  }
  try {
    saveService(target)
    open.value = false
  } catch {
    error.value = '设置未保存，请检查浏览器存储权限'
  }
}
</script>

<template>
  <div class="service">
    <button v-if="!service" class="setup-photo" aria-haspopup="dialog" @click="show">
      <svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="M3 6h4l2-3h6l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/></svg>
      设置拍照识别
    </button>
    <div v-else class="line">
      <small>{{ service.base }}</small>
      <button class="link" aria-haspopup="dialog" @click="show">识别服务设置</button>
    </div>
    <Modal v-if="open" title="拍照识别设置" @close="open=false">
      <p>手动点牌无需配置。拍照时，框内画面会发送到你指定的服务，图片保留规则由对方决定。请只使用可信的服务。</p>
      <div>
        <label for="service-url">识别服务地址</label>
        <input id="service-url" v-model="address" type="url" inputmode="url" autocomplete="off"
          autocapitalize="none" spellcheck="false" placeholder="https://example.com" />
        <small>填写兼容 AgariSnap 的 HTTPS 地址，自动补全 /api。仅保存在当前浏览器。</small>
      </div>
      <div>
        <label><input type="checkbox" v-model="useLogin">使用该服务的登录状态</label>
        <small v-if="useLogin">由服务方验证身份。登录后返回此页测试，浏览器限制第三方 Cookie 时可能无法连接。</small>
      </div>
      <div class="wrap">
        <button @click="check" :disabled="checking">{{ checking ? '正在连接…' : '测试连接' }}</button>
        <a v-if="useLogin && draft" :href="draft.base + '/health'" target="_blank" rel="noopener noreferrer">前往服务登录 ↗</a>
        <small v-else>仅检查服务状态，不上传照片</small>
      </div>
      <p v-if="error" role="alert" class="alert">{{ error }}</p>
      <p v-if="message" role="status" class="status">{{ message }}</p>
      <div class="line">
        <button v-if="service" class="link danger" @click="save(true)">移除服务</button>
        <button class="primary grow" @click="save()">保存设置</button>
      </div>
    </Modal>
  </div>
</template>

<style scoped>
.setup-photo { width:100%; color:var(--green); background:#eff6f1; border-color:#cbdfd3; min-height:44px }
.service small { overflow-wrap:anywhere }
.line small { flex:1; min-width:100px }
input[type=url] { width:100%; border:1px solid #bbcfc4; border-radius:10px; padding:10px; margin:7px 0; font-size:16px; background:white }
label + small { display:block; margin-top:5px }
</style>
