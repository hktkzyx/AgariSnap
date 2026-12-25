<script setup lang="ts">
import { label, palette, type Tile as Code } from './tiles'
import Tile from './Tile.vue'
defineProps<{ red: boolean }>()
defineEmits<{ pick: [tile: Code] }>()
</script>
<template>
  <div class="palette" aria-label="牌库">
    <div v-for="(row, i) of palette.slice(0,4)" :key="i" class="tile-row">
      <button v-for="tile of row" :key="tile" :aria-label="label(tile)" :title="label(tile)" @click="$emit('pick', tile)">
        <Tile :tile="tile" />
      </button>
      <slot v-if="i === 3" name="back" />
    </div>
    <div class="tile-row">
      <template v-if="red">
        <button v-for="tile of palette[4]" :key="tile" :aria-label="label(tile)" :title="label(tile)" @click="$emit('pick', tile)">
          <Tile :tile="tile" />
        </button>
        <small>赤五</small>
      </template>
      <slot />
    </div>
  </div>
</template>
