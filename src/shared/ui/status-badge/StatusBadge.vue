<script setup lang="ts">
// [파일 설명] 상태 배지(정상·경고·위험). 상태를 색과 글자, 점의 모양(원·삼각형·마름모)으로 함께 보여 줍니다.
// 색만으로 구분하지 않는 것은 WCAG 1.4.1(색의 사용) 요구이자 색각 이상 사용자를 위한 배려입니다.
import { HEALTH_LABELS } from '../../api'
import type { HealthState } from '../../api'

// label을 주면 그 글자를, 없으면 상태의 기본 이름(HEALTH_LABELS)을 씁니다.
const { state, label = undefined } = defineProps<{ state: HealthState; label?: string }>()
</script>

<template>
  <span :class="['status-badge', `status-badge--${state}`]">
    <!-- 점은 장식이라 aria-hidden으로 화면 낭독기에서 숨깁니다(글자가 이미 상태를 말함). -->
    <span class="status-badge__dot" aria-hidden="true" />
    <!-- ??: 왼쪽이 null·undefined일 때만 오른쪽 값을 씁니다. -->
    {{ label ?? HEALTH_LABELS[state] }}
  </span>
</template>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.1rem 0.5rem;

  /* currentcolor: 글자 색을 그대로 테두리·점 색으로 씁니다(상태별 색을 한 곳에서만 정하면 됨). */
  border: 1px solid currentcolor;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.status-badge__dot {
  width: 0.5rem;
  height: 0.5rem;
  background: currentcolor;
}

.status-badge--nominal {
  color: var(--color-nominal);
}

.status-badge--nominal .status-badge__dot {
  /* 정상은 원 */
  border-radius: 50%;
}

.status-badge--warning {
  color: var(--color-warning);
}

.status-badge--warning .status-badge__dot {
  /* 경고는 삼각형(clip-path로 사각형을 잘라 냄) */
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}

.status-badge--critical {
  color: var(--color-critical);
}

.status-badge--critical .status-badge__dot {
  /* 위험은 45도 돌린 사각형(마름모) */
  transform: rotate(45deg);
}
</style>
