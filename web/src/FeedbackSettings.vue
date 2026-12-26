<script setup lang="ts">
import { ref } from 'vue'
import Modal from './Modal.vue'
import { isPages, service } from './service'
import { feedbackConsent, feedbackStatus, flushFeedback, pendingCount, sending, setFeedback } from './feedback'

const open = ref(false)
function toggle(event: Event) {
  const input = event.target as HTMLInputElement
  setFeedback(input.checked)
  input.checked = !!feedbackConsent.value
}
</script>

<template>
  <div class="line feedback">
    <button class="link" aria-haspopup="dialog" @click="open=true">
      纠错收集 · {{ feedbackConsent ? '已开启' : '关闭' }}
    </button>
    <small role="status">{{ feedbackStatus || (feedbackConsent ? '纠错或确认存疑牌后才收集' : isPages ? '不额外提交纠错样本' : '识别后不留图') }}</small>
    <Modal v-if="open" title="帮助改善拍照识别" @close="open=false">
      <p>开启后，下一次拍照或选图开始生效。请只框选手牌，避开人脸和其他私人信息。</p>
      <p>改牌、补删牌会留下纠错记录。带问号的牌如果识别无误，点「识别正确」或选回首选也会记录。其余情况不收集样本。</p>
      <p>点「完成，下一手」或成功入账后，整排裁图、识别结果和核对记录会发送至<b>{{ isPages ? service?.base : '本站服务器' }}</b>，供复核和训练模型。不会附带框外画面、玩家姓名或分数。</p>
      <label><input type="checkbox" :checked="!!feedbackConsent" @change="toggle">自动收集纠错样本</label>
      <p>此设置仅用于当前浏览器。离线时最多暂存 20 手，联网后补传。关闭会清除本机待传样本。已上传的样本由服务器管理员管理和删除。</p>
      <div v-if="feedbackConsent" class="line">
        <small>待上传 {{ pendingCount }} 手</small>
        <button v-if="pendingCount" :disabled="sending" @click="flushFeedback">重试上传</button>
      </div>
      <small v-if="feedbackStatus" role="status">{{ feedbackStatus }}</small>
      <button class="primary" @click="open=false">完成</button>
    </Modal>
  </div>
</template>
