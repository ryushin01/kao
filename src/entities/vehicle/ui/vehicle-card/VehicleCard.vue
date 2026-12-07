<script setup lang="ts">
// [파일 설명] 관제 센터의 '등록 탈것' 목록에 들어가는 탈것 카드입니다. 번호판·분류·이름·상태·속도·주행 위치·열린 문제 수를 보여 줍니다.
// 같은 엔터티 안의 설정·선택자는 상대 경로로 가져옵니다(슬라이스 안에서는 공개 API를 거치지 않음).
import { computed } from 'vue'
import type { VehicleSnapshot } from '@shared/api'
import { findRoute } from '@shared/config'
import { formatNumber, formatPercent } from '@shared/lib'
import { StatusBadge } from '@shared/ui'
import { CATEGORY_LABELS } from '../../config/categories'
import { MODEL_PROFILES } from '../../config/models'
import { activeIssues } from '../../model/selectors'

const props = defineProps<{ vehicle: VehicleSnapshot }>()

// 모델의 화면 이름·제원
const profile = computed(() => MODEL_PROFILES[props.vehicle.modelId])
// 주행 경로 이름(서울 지도 경로 설정에서 찾음)
const route = computed(() => findRoute(props.vehicle.routeId))
// 해결되지 않은 문제
const issues = computed(() => activeIssues(props.vehicle))
</script>

<template>
  <!-- article: 홀로 떼어 읽어도 뜻이 통하는 내용 묶음(카드 하나). data-health로 왼쪽 상태 띠 색을 고릅니다. -->
  <article class="vehicle-card" :data-health="vehicle.health">
    <header class="vehicle-card__head">
      <p class="hud-label">{{ vehicle.plate }} · {{ CATEGORY_LABELS[vehicle.kind] }}</p>
      <h3 class="vehicle-card__title">
        <!-- 이름 슬롯: 부모가 링크를 넣으면(관제 센터) 이름이 탈것 상세로 가는 링크가 되고, 없으면 이름만 보입니다. -->
        <slot name="title">{{ profile.displayName }}</slot>
      </h3>
      <StatusBadge :state="vehicle.health" />
    </header>
    <!-- dl·dt·dd: 이름-값 쌍 목록. 화면 낭독기가 '속도, 72km/h'처럼 짝지어 읽습니다. -->
    <dl class="vehicle-card__stats">
      <div>
        <dt>속도</dt>
        <dd class="tabular">{{ formatNumber(vehicle.speed) }}<span class="vehicle-card__unit">km/h</span></dd>
      </div>
      <div>
        <dt>{{ route.name }} · 정각부터</dt>
        <dd class="tabular">{{ vehicle.lap }}바퀴째 · {{ formatPercent(vehicle.progress) }}</dd>
      </div>
      <div>
        <dt>열린 문제</dt>
        <dd class="tabular">{{ issues.length }}건</dd>
      </div>
    </dl>
    <p class="vehicle-card__member">{{ vehicle.member }} · {{ vehicle.paint.name }}</p>
  </article>
</template>

<style scoped>
.vehicle-card {
  position: relative;
  display: grid;
  gap: var(--space-4);
  height: 100%;
  padding: var(--space-6);
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  transition: border-color 0.2s var(--ease-out);
}

.vehicle-card:hover,

/* :focus-within: 카드 안의 링크에 초점이 있어도 테두리를 밝힙니다(키보드 사용자도 어느 카드인지 보임). */
.vehicle-card:focus-within {
  border-color: var(--color-crimson-text);
}

.vehicle-card[data-health='critical'] {
  /* 왼쪽 안쪽 3px 띠로 상태를 한 번 더 표시합니다(배지 글자와 함께). */
  box-shadow: inset 3px 0 0 var(--color-critical);
}

.vehicle-card[data-health='warning'] {
  box-shadow: inset 3px 0 0 var(--color-warning);
}

.vehicle-card__head {
  display: grid;
  gap: var(--space-2);
  justify-items: start;
}

.vehicle-card__title {
  font-size: 1.375rem;
}

.vehicle-card__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  margin: 0;
}

.vehicle-card__stats dt {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.vehicle-card__stats dd {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.9375rem;
}

.vehicle-card__unit {
  margin-left: 0.2em;
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.vehicle-card__member {
  font-size: 0.8125rem;
  color: var(--color-text-muted);
}
</style>
