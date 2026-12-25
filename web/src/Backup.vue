<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import Modal from './Modal.vue'
import { busy, library, save } from './library'
import { exportFile, readFile, when } from './storage'
import type { Book } from './match'

defineProps<{ book?:Book; all?:boolean }>()
const file = ref<HTMLInputElement>()
const plan = shallowRef<Awaited<ReturnType<typeof readFile>>>()
const replace = ref(false)
const message = ref('')
const error = ref('')
let revision:string|null = null
async function restore() {
  const input = file.value!
  const selected = input.files?.[0]
  input.value=''
  if (!selected) return
  error.value=''
  message.value=''
  replace.value=false
  revision=library.value.revision
  try { plan.value = await readFile(selected,library.value) }
  catch(e) { error.value=(e as Error).message }
}
async function confirm() {
  if (revision!==library.value.revision) {
    error.value='预览后本机记录已变化，请关闭后重新选择备份。'
    return
  }
  const changes=plan.value!.merge(replace.value)
  try {
    await save(changes)
    message.value='已导入 '+changes.games!.length+' 场、'+changes.people!.length+' 位牌友。请在历史中查看。'
    error.value=''
    plan.value=undefined
  } catch(e) { error.value=(e as Error).message }
}
</script>
<template>
  <div class="wrap backups">
    <input type="file" hidden accept=".json,application/json" aria-label="导入备份" ref="file" @change="restore">
    <button v-if="book" @click="exportFile(book)">导出</button>
    <button v-if="all" @click="exportFile(library)">全库备份</button>
    <button :class="{link:!book}" @click="file?.click()">{{ book?'导入':'导入备份' }}</button>
    <slot/>
  </div>
  <p v-if="message" role="status">{{ message }}</p>
  <p v-if="error && !plan" role="alert" class="alert">{{ error }}</p>
  <Modal v-if="plan" title="导入备份" @close="plan=undefined;error=''">
    <p>新增 {{ plan.added }} 场、{{ plan.people }} 位牌友。重复 {{ plan.skipped }} 条，冲突 {{ plan.conflicts }} 条。</p>
    <template v-if="plan.conflicts">
      <div class="conflicts">
        <p v-for="g in plan.changed" :key="g.book.id">{{ when(g) }} · {{ g.book.config.names.join('、') }} · {{ g.book.entries.length }} 笔</p>
        <p v-for="p in plan.edited" :key="p.id">牌友 · {{ p.name }}</p>
      </div>
      <label><input type="checkbox" v-model="replace">用备份覆盖以上冲突记录</label>
      <p class="alert" v-if="replace">将替换本机对应记录，可能改变当前牌局和战绩。建议先在历史页全库备份。</p>
      <p v-else>冲突记录保留本机版本。</p>
    </template>
    <p class="alert" role="alert" v-if="error">{{error}}</p>
    <button class="primary" :disabled="busy" @click="confirm">确认导入</button>
  </Modal>
</template>
