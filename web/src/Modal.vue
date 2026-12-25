<script setup lang="ts">
import { onMounted, ref } from 'vue'
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value!.showModal())
</script>
<template>
  <dialog ref="dialog" :aria-label="title" @cancel.prevent="emit('close')" @click.self="emit('close')">
    <div class="modal">
      <div class="line"><h2>{{ title }}</h2><button class="close" aria-label="关闭" @click="emit('close')">×</button></div>
      <slot />
    </div>
  </dialog>
</template>
