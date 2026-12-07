<script setup lang="ts">
// [파일 설명] 지표 하나(냉각수 온도 등)의 지금 값·상태·기준을 보여 주는 칸입니다. 탈것 상세 화면의 실시간 지표 격자에 들어갑니다.
import { computed } from 'vue'
import type { MetricReading } from '@shared/api'
import { formatNumber } from '@shared/lib'
import { StatusBadge } from '@shared/ui'

// defineProps<{…}>(): 타입만으로 props를 선언하는 script setup 문법. 부모가 넘긴 지표 하나를 받습니다.
const props = defineProps<{ metric: MetricReading }>()

// 값을 최솟값~최댓값 사이의 비율(0~1)로 바꿉니다(막대 길이·기준 눈금 위치에 씀).
const ratio = (value: number) => (value - props.metric.min) / (props.metric.max - props.metric.min)
// 막대 채움 너비. 범위를 벗어난 값도 0~100%로 자릅니다.
const fill = computed(() => `${Math.min(100, Math.max(0, ratio(props.metric.value) * 100))}%`)
// 경고 기준이 있는 지표만 상태 배지를 붙입니다(기준 없는 지표는 관찰용).
const watched = computed(() => props.metric.warn !== null)
// 기준을 글자로 적습니다. 예: '경고 105°C 이상 · 위험 115°C 이상'
const limits = computed(() => {
  const { warn, crit, direction, precision, unit } = props.metric
  if (warn === null || crit === null) return ''
  const word = direction === 'high' ? '이상' : '이하'
  return `경고 ${formatNumber(warn, precision)}${unit} ${word} · 위험 ${formatNumber(crit, precision)}${unit} ${word}`
})
</script>

<template>
  <!-- data-state로 상태별 스타일을 고릅니다(CSS 속성 선택자). -->
  <div class="metric" :data-state="metric.state">
    <div class="metric__head">
      <span class="metric__label">{{ metric.label }}</span>
      <StatusBadge v-if="watched" :state="metric.state" />
    </div>
    <p class="metric__value">
      <!-- tabular: 숫자 폭을 고르게 해 값이 바뀌어도 글자가 흔들리지 않게 합니다(base.css). -->
      <span class="tabular">{{ formatNumber(metric.value, metric.precision) }}</span>
      <span class="metric__unit">{{ metric.unit }}</span>
    </p>
    <!-- 막대는 꾸밈이라 화면 낭독기에서 숨깁니다(값과 기준은 글자로 이미 있음). -->
    <div class="metric__bar" aria-hidden="true">
      <span class="metric__fill" :style="{ width: fill }" />
      <!-- 경고·위험 기준 위치에 세로 눈금을 그립니다. -->
      <span v-if="metric.warn !== null" class="metric__tick" :style="{ left: `${ratio(metric.warn) * 100}%` }" />
      <span v-if="metric.crit !== null" class="metric__tick metric__tick--crit" :style="{ left: `${ratio(metric.crit) * 100}%` }" />
    </div>
    <p v-if="limits" class="metric__limits">{{ limits }}</p>
  </div>
</template>

<style scoped>
.metric {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--color-line);
  background: var(--color-surface-raised);
}

.metric[data-state='warning'] {
  /* 경고: 주황 테두리. 위험: 빨강 테두리와 붉은 배경. 색과 배지 글자를 함께 씁니다. */
  border-color: rgb(245 181 68 / 60%);
}

.metric[data-state='critical'] {
  border-color: var(--color-critical);
  background: linear-gradient(180deg, rgb(139 0 0 / 35%), var(--color-surface-raised));
}

.metric__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.metric__label {
  font-size: 0.875rem;
  color: var(--color-text-muted);
}

.metric__value {
  font-family: var(--font-mono);
  font-size: 1.75rem;
  line-height: 1.1;
}

.metric__unit {
  margin-left: 0.25em;
  font-size: 0.875rem;
  color: var(--color-text-muted);
}

.metric__bar {
  position: relative;
  height: 4px;
  background: var(--color-line);
}

.metric__fill {
  /* inset: 0 auto 0 0 = 위·오른쪽(auto)·아래·왼쪽. 왼쪽에 붙여 너비만큼 채웁니다. */
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--color-text);

  /* 값이 바뀔 때 막대가 부드럽게 늘고 줄어듭니다. */
  transition: width 0.4s var(--ease-out);
}

[data-state='warning'] .metric__fill {
  background: var(--color-warning);
}

[data-state='critical'] .metric__fill {
  background: var(--color-critical);
}

.metric__tick {
  position: absolute;
  top: -4px;
  width: 1px;
  height: 12px;
  background: var(--color-warning);
}

.metric__tick--crit {
  background: var(--color-critical);
}

.metric__limits {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}
</style>
