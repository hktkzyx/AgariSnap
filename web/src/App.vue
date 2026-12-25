<script setup lang="ts">
import { computed, ref } from 'vue'
import Tile from './Tile.vue'
import { scoreExample, type WinnerTile } from './example'

const groups = [
  ['m', [2, 3, 4]],
  ['p', [4, 5, 6]],
  ['s', [3, 4, 5]],
  ['s', [6, 7, 8]],
  ['p', [8, 8]],
] as const
const choices = [2, 3] as const
const win = ref<WinnerTile>(2)
const result = computed(() => scoreExample(win.value))
</script>

<template>
  <main>
    <header>
      <img src="/mark.svg" alt="" width="42" height="42">
      <h1>一拍即和 <small>AgariSnap</small></h1>
      <span>算分示例</span>
    </header>

    <section class="score" aria-label="算分结果" aria-live="polite">
      <div class="round">东一局 <span>·</span> 0 本场 <span>·</span> 0 供托</div>
      <div class="points">
        <strong>{{ result.points.toLocaleString('en-US') }}</strong> 点
        <span>{{ result.han }} 番 {{ result.fu }} 符</span>
      </div>
      <div class="yaku">{{ result.yaku.join('　+　') }}</div>
      <div class="pay">
        <span>西家放铳　→　南家荣和</span>
        <span>门清 · 无宝牌</span>
      </div>
    </section>

    <section class="hand">
      <h2>和牌后的手牌</h2>
      <div class="tiles" role="img" aria-label="二三四万，四五六筒，三四五索，六七八索，八八筒">
        <div v-for="([suit, ranks], i) in groups" :key="i" class="group">
          <Tile v-for="(rank, j) in ranks" :key="j" :rank="rank" :suit="suit"
            :class="{ selected: suit === 'm' && rank === win }" />
        </div>
      </div>
      <h2 id="win">最后和的是哪张？</h2>
      <div class="choices" role="group" aria-labelledby="win">
        <button v-for="n in choices" :key="n" :aria-pressed="n === win" @click="win = n">
          <Tile suit="m" :rank="n" />
          {{ n === 2 ? '二万' : '三万' }}
        </button>
      </div>
      <p aria-live="polite"><b>{{ result.wait }}</b>{{ result.explanation }}</p>
    </section>
  </main>
</template>
