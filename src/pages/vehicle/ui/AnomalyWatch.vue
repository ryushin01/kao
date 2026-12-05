<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import type { MetricReading } from '@shared/api'
import { formatPercent, whenNearViewport } from '@shared/lib'
import { HudPanel } from '@shared/ui'
import type { Detector } from '../lib/anomaly-detector'
import { useAnomalyWatch } from '../model/use-anomaly-watch'

/**
 * AI 이상 징후 예측: 최근 16초 흐름을 TensorFlow.js 모델이 이 기기에서 읽어, 지금은 기준 안이어도 곧 경고선을 넘을
 * 지표를 미리 알려 줍니다. 모델과 TensorFlow.js는 이 패널이 화면 가까이 올 때 받습니다.
 */
const props = defineProps<{ metrics: readonly MetricReading[]; load?: () => Promise<Detector> }>()
const { status, risks, announcement, lookahead, start } = useAnomalyWatch(() => props.metrics, props.load ? { load: props.load } : {})
const root = useTemplateRef<{ $el: Element }>('root')
let cancel = () => {}
onMounted(() => {
  if (root.value?.$el) cancel = whenNearViewport(root.value.$el, () => void start())
})
onBeforeUnmount(() => cancel())
</script>

<template>
  <HudPanel ref="root" labelledby="anomaly-title" class="anomaly">
    <h2 id="anomaly-title" class="anomaly__title">AI 이상 징후 예측</h2>
    <p class="anomaly__note">
      최근 16초 흐름을 보고 {{ lookahead }}초 안에 경고선을 넘을지 TensorFlow.js 모델이 이 기기에서 계산합니다. 경고 전에 미리 알리는 참고 정보이며, 실제 경고는
      기준값으로 판단합니다.
    </p>
    <p v-if="status === 'loading' || status === 'idle'" class="anomaly__state">모델을 불러오는 중입니다.</p>
    <p v-else-if="status === 'error'" class="anomaly__state">모델을 불러오지 못해 예측을 쉽니다. 실시간 지표와 경고는 그대로 받습니다.</p>
    <p v-else-if="!risks.length" class="anomaly__state">흐름을 모으는 중입니다(약 16초).</p>
    <ul v-else class="anomaly__list">
      <li v-for="risk in risks" :key="risk.key" class="anomaly__item" :data-flagged="risk.flagged">
        <span class="anomaly__label">{{ risk.label }}</span>
        <span class="anomaly__bar" aria-hidden="true"><span class="anomaly__fill" :style="{ width: `${Math.round(risk.probability * 100)}%` }" /></span>
        <span class="anomaly__value tabular">{{ formatPercent(risk.probability) }}</span>
        <span class="anomaly__verdict">
          <span aria-hidden="true">{{ risk.flagged ? '▲' : '·' }}</span>
          {{ risk.flagged ? '곧 경고선 도달 예상' : '평소 흐름' }}
        </span>
      </li>
    </ul>
    <p class="visually-hidden" role="status">{{ announcement }}</p>
  </HudPanel>
</template>

<style scoped>
.anomaly {
  display: grid;
  gap: var(--space-3);
}

.anomaly__title {
  font-size: var(--text-lg, 1.125rem);
}

.anomaly__note,
.anomaly__state {
  color: var(--color-text-muted);
}

.anomaly__list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.anomaly__item {
  display: grid;
  grid-template-columns: minmax(7rem, 1fr) minmax(6rem, 2fr) 4rem minmax(9rem, auto);
  gap: var(--space-3);
  align-items: center;
}

.anomaly__bar {
  position: relative;
  height: 0.375rem;
  background: var(--color-line);
}

.anomaly__fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--color-text);
}

.anomaly__item[data-flagged='true'] .anomaly__fill {
  background: var(--color-warning);
}

.anomaly__item[data-flagged='true'] .anomaly__verdict {
  color: var(--color-warning);
  font-weight: 700;
}

.anomaly__value {
  text-align: right;
}

@media (width <= 40rem) {
  .anomaly__item {
    grid-template-columns: 1fr 4rem;
    row-gap: var(--space-1);
    padding-block: var(--space-2);
  }

  .anomaly__bar {
    grid-column: 1 / -1;
    order: 1;
  }

  .anomaly__verdict {
    grid-column: 1 / -1;
    order: 2;
  }
}
</style>
