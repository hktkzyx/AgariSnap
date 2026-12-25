<script setup lang="ts">
import { ref } from 'vue'
import { appearances, busy, people, save } from './library'
import type { Person } from './storage'
import Modal from './Modal.vue'
defineEmits<{profile:[id:string]}>()
const draft=ref<Person>()
const error=ref('')
function edit(p?:Person) {
  draft.value=p?{...p}:{id:'',name:'',note:'',enabled:true}
  error.value=''
}
async function commit(enabled:boolean) {
  const p=draft.value!
  if (!p.name) { error.value='请输入称呼'; return }
  if (people.value.some(q=>q.id!==p.id && q.name===p.name && q.note===p.note)) {
    error.value='已有相同称呼的牌友，请填写不同的备注。'
    return
  }
  try {
    await save({people:[{...p,id:p.id||crypto.randomUUID(),enabled}]})
    draft.value=undefined
  } catch (e) { error.value=(e as Error).message }
}
</script>
<template>
  <div class="narrow page">
    <div class="line"><h2>牌友</h2><button class="link" @click="edit()">＋ 新增牌友</button></div>
    <p>点名字查看个人战绩。改名和停用都保留历史。</p>
    <section class="panel list">
      <p v-if="!people.length" class="empty">还没有牌友。新增常用牌友后，开桌就能直接选人。</p>
      <div class="person-row" v-for="p in people" :key="p.id">
        <button class="link person" @click="$emit('profile',p.id)">
          <span class="avatar" aria-hidden="true">{{Array.from(p.name)[0]}}</span>
          <span>{{p.name}}<small v-if="p.note">{{p.note}}</small></span>
        </button>
        <small>{{p.enabled?(appearances.get(p.id)??0)+' 场':'已停用'}}</small>
        <button class="link" :aria-label="'编辑'+p.name" @click="edit(p)">编辑</button>
      </div>
    </section>
    <Modal v-if="draft" :title="draft.id?'编辑牌友':'新增牌友'" @close="draft=undefined">
      <label>称呼 <input class="grow" type="text" v-model.trim="draft.name" maxlength="16" placeholder="桌上常用的名字"></label>
      <label>备注 <input class="grow" type="text" v-model.trim="draft.note" maxlength="48" placeholder="可选，用来区分同名牌友"></label>
      <p v-if="draft.id">停用后不再出现在新开桌的名单中，仍可恢复。</p>
      <p v-if="error" class="alert" role="alert">{{error}}</p>
      <div class="wrap">
        <button v-if="draft.id" :disabled="busy" @click="commit(!draft.enabled)">{{draft.enabled?'停用':'恢复'}}</button>
        <button class="primary grow" :disabled="busy" @click="commit(draft.enabled)">保存</button>
      </div>
    </Modal>
  </div>
</template>
