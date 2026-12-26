<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Hand } from './scoring'
import { recognize, type Box, type Reply } from './recognition'
import { feedbackConsent } from './feedback'
import FeedbackSettings from './FeedbackSettings.vue'
import ServiceSettings from './ServiceSettings.vue'
import { isPages, service } from './service'
import { cameraAspect, requestLandscape, viewfinderRect } from './camera'
import Modal from './Modal.vue'

const props = defineProps<{ hand: Hand; focus?: Box }>()
const emit = defineEmits<{ detected: [reply:Reply, image:Blob, consent:string]; photo: [src:string] }>()
const video = ref<HTMLVideoElement>()
const canvas = ref<HTMLCanvasElement>()
const album = ref<HTMLInputElement>()
const camera = ref<HTMLInputElement>()
const stream = shallowRef<MediaStream>()
const ready = ref(false)
let releaseLandscape: (() => void) | undefined
const stage = ref<''|'camera'|'crop'>('')
const crop = ref<Box>([0,0,1,1])
const preview = ref('')
const busy = ref(false)
const error = ref('')
let blob: Blob | undefined
let request: AbortController | undefined
let revision = 0
let anchor: number[] | undefined

function cancel() {
  revision++
  request?.abort()
  request = undefined
  busy.value = false
}
function stopCamera() {
  stream.value?.getTracks().forEach(t => t.stop())
  stream.value = undefined
  ready.value = false
  releaseLandscape?.()
  releaseLandscape = undefined
}
function close() {
  cancel()
  stopCamera()
  stage.value = ''
  anchor = undefined
}
function clear() {
  close()
  blob = undefined
  error.value = ''
  URL.revokeObjectURL(preview.value)
  preview.value = ''
  emit('photo','')
}
defineExpose({ clear, cancel })
watch(() => props.hand, cancel, { deep:true, flush:'sync' })
// Never retry a previously selected photo against a different server.
watch(() => service.value?.base, clear, { flush:'sync' })
function onHide() {
  if (document.hidden && stage.value === 'camera') close()
}
onMounted(() => document.addEventListener('visibilitychange', onHide))
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onHide)
  close()
  URL.revokeObjectURL(preview.value)
})

async function openCamera() {
  close()
  error.value = ''
  const key = revision
  const release = await requestLandscape()
  if (key !== revision || document.hidden) { release?.(); return }
  releaseLandscape = release
  stage.value = 'camera'
  try {
    const feed = await navigator.mediaDevices.getUserMedia({
      audio:false, video:{ facingMode:{ ideal:'environment' }, aspectRatio:{ ideal:cameraAspect },
        width:{ ideal:2560 }, height:{ ideal:1440 } },
    })
    if (key !== revision) { feed.getTracks().forEach(t => t.stop()); return }
    stream.value = feed
    video.value!.srcObject = feed
    await video.value!.play()
  } catch {
    if (key !== revision) return
    close()
    error.value = '相机不可用，请检查授权或改用系统相机、相册'
  }
}
async function draw(source: CanvasImageSource, width: number, height: number, guided = false) {
  if (!width || !height) return
  const { x,y,w,h } = guided ? viewfinderRect(width,height) : { x:0,y:0,w:width,h:height }
  stage.value = 'crop'
  await nextTick()
  const el = canvas.value
  if (!el) return
  const scale = Math.min(1, 3200 / Math.max(w,h))
  el.width = Math.round(w*scale)
  el.height = Math.round(h*scale)
  el.getContext('2d')!.drawImage(source,x,y,w,h,0,0,el.width,el.height)
  stopCamera()
  crop.value = guided ? [.04,.35,.96,.65] : w/h > 3 ? [0,0,1,1] : [.03,.35,.97,.65]
}
function shoot() {
  const el = video.value!
  if (el.readyState >= 2) void draw(el,el.videoWidth,el.videoHeight,true)
}
async function load(event: Event) {
  const el = event.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ''
  if (!file) return
  close()
  error.value = ''
  const key = revision
  try {
    const img = await createImageBitmap(file, { imageOrientation:'from-image' })
    try {
      if (key === revision) await draw(img,img.width,img.height)
    } finally { img.close() }
  } catch {
    if (key === revision) { close(); error.value = '无法打开照片，请选择 JPEG 或 PNG' }
  }
}
function rotate() {
  const el = canvas.value!
  const tmp = document.createElement('canvas')
  tmp.width = el.width
  tmp.height = el.height
  tmp.getContext('2d')!.drawImage(el,0,0)
  el.width = tmp.height
  el.height = tmp.width
  const ctx = el.getContext('2d')!
  ctx.translate(el.width,0)
  ctx.rotate(Math.PI/2)
  ctx.drawImage(tmp,0,0)
  crop.value = [0,0,1,1]
}
function pointer(event: PointerEvent, start = false) {
  const el = canvas.value!
  const rect = el.getBoundingClientRect()
  const x = Math.min(1, Math.max(0, (event.clientX - rect.left)/rect.width))
  const y = Math.min(1, Math.max(0, (event.clientY - rect.top)/rect.height))
  if (start) {
    el.setPointerCapture(event.pointerId)
    anchor = [x,y]
  } else if (anchor) {
    const [a,b] = anchor
    crop.value = [Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)]
  }
}
function style([l,t,r,b]: Box) {
  return { left:l*100+'%', top:t*100+'%', width:(r-l)*100+'%', height:(b-t)*100+'%' }
}
const selection = computed(() => style(crop.value))

async function upload() {
  if (!blob || busy.value) return
  cancel()
  const key = revision
  const controller = request = new AbortController()
  busy.value = true
  error.value = ''
  const timer = setTimeout(() => controller.abort(), 8500)
  const consent = feedbackConsent.value
  const image = blob
  try {
    const result = await recognize(image, controller.signal)
    if (key !== revision || controller.signal.aborted) return
    emit('detected', result, image, consent)
  } catch (e) {
    if (key !== revision) return
    error.value = controller.signal.aborted ? '识别超时' :
      e instanceof TypeError ? (isPages ? '无法连接，请检查网络、登录状态和服务端跨域设置' : '无法连接识别服务，请检查网络') :
      (e as Error).message
  } finally {
    clearTimeout(timer)
    if (key === revision) { request = undefined; busy.value = false }
  }
}
function submit() {
  const el = canvas.value!
  const [l,t,r,b] = crop.value
  const w = (r-l)*el.width, h = (b-t)*el.height
  if (w<32 || h<12) { error.value = '框选太小，请重新拖动'; return }
  const cropped = document.createElement('canvas')
  const ratio = Math.min(1,2400/w,1600/h)
  cropped.width = Math.round(w*ratio)
  cropped.height = Math.round(h*ratio)
  cropped.getContext('2d')!.drawImage(el, l*el.width,t*el.height,w,h,0,0,cropped.width,cropped.height)
  close()
  const key = revision
  cropped.toBlob(data => {
    if (revision !== key) return
    if (!data || data.size > 3*1024*1024) { error.value = '请重新框选更小的牌面'; return }
    blob = data
    URL.revokeObjectURL(preview.value)
    preview.value = URL.createObjectURL(data)
    emit('photo',preview.value)
    void upload()
  },'image/jpeg',0.93)
}
</script>

<template>
  <div class="capture">
    <div v-if="service" class="capture-actions">
      <button class="primary" @click="openCamera">
        <svg viewBox="0 0 24 24" class="icon"><path d="M3 6h4l2-3h6l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/></svg>
        {{ preview ? '重新拍照' : '拍照识别' }}
      </button>
      <button @click="cancel(); album?.click()">
        <svg viewBox="0 0 24 24" class="icon"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="m4 18 6-6 4 4 3-3 4 4"/><circle cx="15" cy="8" r="1.5"/></svg>
        相册选图
      </button>
    </div>
    <input type="file" hidden accept="image/*" ref="album" aria-label="相册照片" @change="load">
    <input type="file" hidden accept="image/*" capture="environment" ref="camera" aria-label="系统相机" @change="load">
    <ServiceSettings v-if="isPages" />
    <FeedbackSettings v-if="service" />
    <div class="original" v-if="preview">
      <img :src="preview" alt="本次上传的牌面裁图">
      <div v-if="focus" class="frame" :style="style(focus)"></div>
    </div>
    <div v-if="busy" role="status" class="line">正在识别这排手牌… <button @click="cancel">改用手输</button></div>
    <div v-if="error" role="alert" class="alert">
      {{ error }}，也可以直接手输。
      <button v-if="blob" @click="upload">重试</button>
      <button @click="camera?.click()">系统相机</button>
      <a v-if="service && error.includes('登录') && (!isPages || service.useLogin)"
        :href="service.base + '/health'" target="_blank" rel="noopener noreferrer">重新登录</a>
      <span v-else-if="isPages && error.includes('登录')">如需登录，请在识别服务设置中启用。</span>
    </div>
    <button v-if="preview && !busy" class="link" @click="clear">移除照片</button>
    <Modal v-if="stage" :class="stage+'-dialog'" :title="stage === 'camera' ? '横向拍摄 · 对准一排手牌' : '框选手牌'" @close="close">
      <template v-if="stage === 'camera'">
        <div class="lens">
          <div class="original viewfinder" :style="{aspectRatio:cameraAspect}">
            <video ref="video" muted playsinline autoplay @canplay="ready=true"></video>
            <div class="frame guide"></div>
          </div>
          <div class="line shutter">
            <button @click="close(); camera?.click()">系统相机</button>
            <button class="primary" :disabled="!ready" @click="shoot">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6" fill="currentColor"/></svg>
              拍摄
            </button>
          </div>
        </div>
      </template>
      <template v-else>
        <p>拖出横框，只保留一排正向手牌。指示牌请另录。</p>
        <div class="crop-area">
          <canvas ref="canvas" @pointerdown="pointer($event,true)" @pointermove="pointer($event)"
            @pointerup="anchor = undefined" @pointercancel="anchor = undefined"></canvas>
          <div class="frame" :style="selection"></div>
        </div>
        <div class="line">
          <button @click="rotate">旋转</button><button @click="crop = [0,0,1,1]">全图</button>
          <button class="primary" @click="submit">上传裁图识别</button>
        </div>
        <small>
          <template v-if="isPages">框内画面将发送至 <b>{{ service?.base }}</b>，</template>
          <template v-else>只上传框内画面，</template>识别成功会替换手牌。
          <template v-if="feedbackConsent">已开启纠错收集。仅在纠错或确认存疑牌后，完成本手时另传裁图和标注。</template>
          <template v-else>{{ isPages ? '对方决定是否保留图片。' : '服务端不保留图片。' }}</template>
        </small>
        <p v-if="error" class="alert">{{ error }}</p>
      </template>
    </Modal>
  </div>
</template>
