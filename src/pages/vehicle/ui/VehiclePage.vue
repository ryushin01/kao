<script setup lang="ts">
// [파일 설명] 탈것 상세 화면(/fleet/:id): 이동 경로, 상태 머리글, 턴테이블 미니어처, 문제와 원격 조치, 실시간 지표, AI 이상 징후,
// 지표 이력 그래프, 경로 위치 지도, 이 탈것의 조치 기록. 관제 요원은 조치 버튼을, 회원은 자기 탈것의 상태 안내만 봅니다.
import { computed } from 'vue'
import { NuxtLink } from '#components'
import { createError, useFetch, useHead, useRoute } from '#imports'
import { FLEET_URL } from '@shared/api'
import type { FleetFrame } from '@shared/api'
import { findRoute } from '@shared/config'
import { formatNumber, formatPercent } from '@shared/lib'
import { HudPanel, StatusBadge } from '@shared/ui'
import { useSession, useSessionExpiry } from '@entities/session'
import { CATEGORY_LABELS, MODEL_PROFILES, MetricReadout, useLiveFleet } from '@entities/vehicle'
import AnomalyWatch from './AnomalyWatch.vue'
import { RemoteActionPanel } from '@features/remote-action'
import { ActionLog } from '@widgets/action-log'
import { FleetTracker } from '@widgets/fleet-tracker'
import { LiveAnnouncer } from '@widgets/live-announcer'
import { VehicleShowcase } from '@widgets/vehicle-showcase'
import MetricHistory from './MetricHistory.vue'

// 주소의 :id 같은 경로 정보
const route = useRoute()
const { user } = useSession()
const isOperator = computed(() => user.value?.role === 'operator')
// 주소의 :id. 문자열로 바꿔 둡니다(배열일 수 있는 타입을 좁힘).
const vehicleId = computed(() => String(route.params.id))

// 관제 센터와 같은 key라, 관제 센터에서 넘어오면 받아 둔 프레임을 그대로 씁니다.
const { data } = await useFetch<FleetFrame>(FLEET_URL, { key: 'fleet' })
// 볼 수 없거나 없는 탈것이면 404 오류 화면(app/error.vue)을 띄웁니다. fatal: 브라우저 이동 중에도 오류 화면으로
if (!data.value?.vehicles.some((vehicle) => vehicle.id === vehicleId.value)) {
  throw createError({ statusCode: 404, message: '등록되지 않은 탈것입니다.', fatal: true })
}
// 화면을 연 채 세션이 끝나면 로그인 화면으로 보내고, 로그인하면 이 화면으로 돌아옵니다.
// 마지막 상태는 이 기기에 저장해 오프라인에서 저장해 둔 화면을 열 때 씁니다.
const { frame, applyAction } = useLiveFleet(data, { onUnauthorized: useSessionExpiry(), rememberAs: () => user.value?.id })

// 위에서 있는 탈것인지 확인했으므로 !(non-null 단언)로 '반드시 있음'을 타입 검사기에 알립니다.
const vehicle = computed(() => frame.value!.vehicles.find((item) => item.id === vehicleId.value)!)
const profile = computed(() => MODEL_PROFILES[vehicle.value.modelId])
const title = computed(() => profile.value.displayName)
// 문제 목록: 해결되지 않은 것 먼저, 그 안에서는 최근 것부터. Number(true)=1이라 해결된 것이 뒤로 갑니다.
const issues = computed(() =>
  [...vehicle.value.issues].sort((a, b) => Number(a.status === 'resolved') - Number(b.status === 'resolved') || b.detectedAt - a.detectedAt),
)
const log = computed(() => frame.value!.log.filter((entry) => entry.vehicleId === vehicleId.value))

// 제목을 함수로 주면 탈것 이름이 바뀔 때 탭 제목도 따라 바뀝니다.
useHead({ title: () => `${title.value} — KAO 관제` })
</script>

<template>
  <div class="vehicle">
    <!-- 이동 경로(breadcrumb). nav에 이름을 붙여 화면 낭독기의 영역 목록에 '이동 경로'로 보입니다. -->
    <nav class="vehicle__crumbs" aria-label="이동 경로">
      <ol>
        <li v-if="isOperator"><NuxtLink to="/fleet">관제 센터</NuxtLink></li>
        <li v-else><NuxtLink to="/">소개</NuxtLink></li>
        <li>
          <!-- aria-current="page": 지금 보는 화면임을 알립니다. -->
          <a :href="`/fleet/${vehicle.id}`" aria-current="page">{{ title }}</a>
        </li>
      </ol>
    </nav>

    <header class="vehicle__head">
      <p class="hud-label">{{ vehicle.plate }} · {{ CATEGORY_LABELS[vehicle.kind] }} · {{ vehicle.member }}</p>
      <h1 class="vehicle__title">{{ title }}</h1>
      <p class="vehicle__model">{{ vehicle.model }} · {{ vehicle.year }} · {{ vehicle.paint.name }}</p>
      <div class="vehicle__state">
        <StatusBadge :state="vehicle.health" />
        <!-- 실차 신호인지 시뮬레이션인지 글자로 밝힙니다. -->
        <span class="vehicle__source" :data-source="vehicle.source">{{ vehicle.source === 'live' ? '실차 신호' : '시뮬레이션' }}</span>
        <span class="tabular">{{ formatNumber(vehicle.speed) }} km/h</span>
        <!-- 실차 GPS가 경로에서 벗어나면 실제 좌표를 보여 줍니다. -->
        <span v-if="vehicle.gps && !vehicle.gps.onRoute">
          {{ findRoute(vehicle.routeId).name }}에서 벗어남 · GPS {{ formatNumber(vehicle.gps.lat, 5) }}, {{ formatNumber(vehicle.gps.lng, 5) }}
        </span>
        <span v-else>
          {{ findRoute(vehicle.routeId).name }} · 정각부터 {{ vehicle.lap }}바퀴째 · {{ formatPercent(vehicle.progress)
          }}<template v-if="vehicle.positionSource === 'gps'"> · GPS 기준</template>
        </span>
        <span v-if="vehicle.speedCap" class="vehicle__cap">속도 제한 {{ vehicle.speedCap }} km/h 적용 중</span>
      </div>
    </header>

    <div class="vehicle__top">
      <HudPanel labelledby="miniature-title" class="vehicle__miniature">
        <h2 id="miniature-title" class="vehicle__section-title">미니어처</h2>
        <!-- 턴테이블 3D 미니어처(화면 가까이 올 때 three.js를 받음) -->
        <VehicleShowcase :vehicle="vehicle" />
        <dl class="vehicle__spec">
          <div v-for="spec in profile.specs" :key="spec.label">
            <dt>{{ spec.label }}</dt>
            <dd>{{ spec.value }}</dd>
          </div>
        </dl>
      </HudPanel>

      <HudPanel labelledby="issues-title" class="vehicle__issues">
        <h2 id="issues-title" class="vehicle__section-title">문제와 원격 조치</h2>
        <ul v-if="issues.length">
          <li v-for="issue in issues" :key="issue.id">
            <RemoteActionPanel :vehicle-id="vehicle.id" :vehicle-name="title" :issue="issue" :readonly="!isOperator" @success="applyAction" />
          </li>
        </ul>
        <p v-else class="vehicle__empty">감지된 문제가 없습니다. 모든 지표가 기준 안에 있습니다.</p>
      </HudPanel>
    </div>

    <section class="vehicle__telemetry" aria-labelledby="telemetry-title">
      <h2 id="telemetry-title" class="vehicle__section-title">실시간 지표</h2>
      <ul>
        <li v-for="metric in vehicle.metrics" :key="metric.key">
          <MetricReadout :metric="metric" />
        </li>
      </ul>
    </section>

    <!-- AI 이상 징후 예측(TensorFlow.js, 화면 가까이 올 때 모델을 받음) -->
    <AnomalyWatch :metrics="vehicle.metrics" />

    <MetricHistory :vehicle-id="vehicle.id" :metrics="vehicle.metrics" :live="vehicle.source === 'live'" />

    <div class="vehicle__bottom">
      <!-- 경로 위치: 관제 지도를 이 탈것을 따라가는 시점으로 엽니다. -->
      <FleetTracker :frame="frame!" :initial-follow="vehicle.id" title="경로 위치" />
      <ActionLog :entries="log" title="이 탈것의 조치 기록" />
    </div>

    <LiveAnnouncer :frame="frame" />
  </div>
</template>

<style scoped>
.vehicle {
  display: grid;
  gap: var(--space-8);
  max-width: var(--content-max);
  margin: 0 auto;
  padding: var(--space-8) var(--gutter) var(--space-24);
}

.vehicle__crumbs ol {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.875rem;
}

.vehicle__crumbs li + li::before {
  /* 구분자는 꾸밈이라 화면 낭독기가 읽지 않게 대체 글자를 비웁니다(content: '…' / '' 문법. 대체 글자 문법을 모르는 브라우저는 첫 줄을 씀). */
  content: '/';
  content: '/' / '';
  margin-right: var(--space-2);
  color: var(--color-text-muted);
}

.vehicle__crumbs a {
  display: inline-flex;
  min-height: 2.75rem;
  align-items: center;
  color: var(--color-text-muted);
}

.vehicle__crumbs a[aria-current='page'] {
  color: var(--color-text);
  text-decoration: none;
}

.vehicle__head {
  display: grid;
  gap: var(--space-3);
}

.vehicle__title {
  font-size: clamp(2.5rem, 7vw, 5rem);
  font-weight: 800;
  letter-spacing: -0.04em;
}

.vehicle__model {
  color: var(--color-text-muted);
}

.vehicle__state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-4);
  font-family: var(--font-mono);
  font-size: 0.875rem;
}

.vehicle__source {
  padding: 0.1rem 0.5rem;
  border: 1px solid var(--color-line-strong);
  font-size: 0.75rem;
}

.vehicle__source[data-source='live'] {
  border-color: var(--color-nominal);
  color: var(--color-nominal);
}

.vehicle__cap {
  color: var(--color-warning);
}

.vehicle__top,
.vehicle__bottom {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: var(--space-6);
  align-items: start;
}

@media (width < 64rem) {
  .vehicle__top,
  .vehicle__bottom {
    grid-template-columns: minmax(0, 1fr);
  }
}

.vehicle__miniature,
.vehicle__issues {
  display: grid;
  gap: var(--space-4);
}

.vehicle__section-title {
  font-size: 1.5rem;
}

.vehicle__spec {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  gap: var(--space-3);
  margin: 0;
}

.vehicle__spec dt {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.vehicle__spec dd {
  margin: 0;
  font-family: var(--font-mono);
}

.vehicle__issues ul,
.vehicle__telemetry ul {
  display: grid;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.vehicle__telemetry {
  display: grid;
  gap: var(--space-4);
}

.vehicle__telemetry ul {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
}

.vehicle__empty {
  color: var(--color-text-muted);
}
</style>
