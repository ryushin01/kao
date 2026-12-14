<script setup lang="ts">
// [파일 설명] 관제 센터 화면(/fleet, 관제 요원 전용): 요약 숫자, 3D 관제 지도, 분류 필터, 조치 대기열, 조치 기록, 등록 탈것.
// 데이터 흐름: 서버 렌더링 때 useFetch로 첫 프레임을 받아 HTML에 넣고 → 브라우저에서 useLiveFleet이 SSE로 0.5초마다 바꿉니다.
import { computed, onMounted, ref, watch } from 'vue'
import { NuxtLink } from '#components'
import { preloadRouteComponents, useFetch, useHead, useRoute } from '#imports'
import { FLEET_URL } from '@shared/api'
import type { FleetFrame, VehicleKind } from '@shared/api'
import { formatClock, toIsoString } from '@shared/lib'
import { HudPanel } from '@shared/ui'
import { useSession, useSessionExpiry } from '@entities/session'
import { CATEGORY_LABELS, MODEL_PROFILES, VEHICLE_CATEGORIES, VehicleCard, activeIssues, fleetSummary, useLiveFleet } from '@entities/vehicle'
import { RemoteActionPanel } from '@features/remote-action'
import { ActionLog } from '@widgets/action-log'
import { FleetTracker } from '@widgets/fleet-tracker'
import { preloadShowcaseScene } from '@widgets/vehicle-showcase'
import { LiveAnnouncer } from '@widgets/live-announcer'

// 브라우저 탭 제목(페이지마다 고유한 title, WCAG 2.4.2)
useHead({ title: '관제 센터 — KAO' })

// useFetch: 서버 렌더링 중에 받아 HTML에 실어 보내고, 브라우저는 다시 받지 않습니다. key가 같으면 탈것 상세와 결과를 나눠 씁니다.
// await가 있어 이 컴포넌트는 데이터를 받을 때까지 기다렸다 그려집니다(Nuxt가 Suspense로 감쌈).
const { data } = await useFetch<FleetFrame>(FLEET_URL, { key: 'fleet' })
const { user } = useSession()
// 화면을 연 채 세션이 끝나면 로그인 화면으로 보내고, 로그인하면 이 화면으로 돌아옵니다.
// 마지막 상태는 이 기기에 저장해 오프라인에서 저장해 둔 화면을 열 때 씁니다.
const { frame, status, applyAction } = useLiveFleet(data, { onUnauthorized: useSessionExpiry(), rememberAs: () => user.value?.id })

// 요약 숫자(조치 필요·위험·조치 중)
const summary = computed(() => (frame.value ? fleetSummary(frame.value) : null))

// 탈것 화면 조각(화면과 3D 턴테이블)을 미리 받아 둡니다. 탈것을 누르면 바로 열리고, 서비스 워커가 미리 저장한 탈것 화면을
// 오프라인에서도 열 수 있습니다(탈것 화면의 HTML에는 그 화면 조각이 적혀 있지 않아 서비스 워커가 따로 알 수 없음).
onMounted(() => {
  const first = frame.value?.vehicles[0]
  if (!first || !navigator.onLine) return
  void preloadRouteComponents(`/fleet/${first.id}`).catch(() => {})
  void preloadShowcaseScene().catch(() => {})
})

// 분류 필터: 아래의 조치 대기열·조치 기록·등록 탈것에 함께 적용합니다.
// 처음 값은 주소의 ?kind=에서 읽어, 새로 고치거나 주소를 공유해도 같은 분류가 보입니다. 모르는 값이면 전체입니다.
const route = useRoute()
const kind = ref<VehicleKind | 'all'>(VEHICLE_CATEGORIES.find((category) => category.kind === route.query.kind)?.kind ?? 'all')
// 고른 분류를 주소에 남깁니다. 라우터로 옮기면 화면 이동으로 다뤄져 로딩 화면·초점 이동이 일어나므로 주소만 바꿉니다.
watch(kind, (value) => {
  const url = new URL(window.location.href)
  if (value === 'all') url.searchParams.delete('kind')
  else url.searchParams.set('kind', value)
  // history.state를 그대로 넘겨야 vue-router가 넣어 둔 뒤로 가기 정보가 남습니다.
  window.history.replaceState(window.history.state, '', url)
})
// 분류별 대수. 0.5초마다 오는 프레임에서 분류 수만큼 다시 세지 않게 한 번에 셉니다.
const kindCounts = computed(() => {
  const counts = new Map<VehicleKind, number>()
  for (const vehicle of frame.value?.vehicles ?? []) counts.set(vehicle.kind, (counts.get(vehicle.kind) ?? 0) + 1)
  return counts
})
// 필터 버튼은 지금 달리는 탈것이 있는 분류만 보입니다.
const categories = computed(() => VEHICLE_CATEGORIES.filter((category) => kindCounts.value.has(category.kind)))
// 고른 분류의 탈것
const shown = computed(() => (frame.value?.vehicles ?? []).filter((vehicle) => kind.value === 'all' || vehicle.kind === kind.value))
// 고른 분류 탈것의 조치 기록. Set으로 id를 찾으면 배열 includes보다 빠릅니다.
const shownLog = computed(() => {
  const ids = new Set(shown.value.map((vehicle) => vehicle.id))
  return (frame.value?.log ?? []).filter((entry) => ids.has(entry.vehicleId))
})
const scopeLabel = computed(() => (kind.value === 'all' ? '전체' : CATEGORY_LABELS[kind.value]))

// 조치 대기열: 해결되지 않은 문제를 위험 먼저, 같은 등급이면 먼저 감지된 순서로
const queue = computed(() =>
  shown.value
    .flatMap((vehicle) => activeIssues(vehicle).map((issue) => ({ vehicle, issue })))
    .sort((a, b) => (a.issue.severity === b.issue.severity ? a.issue.detectedAt - b.issue.detectedAt : a.issue.severity === 'critical' ? -1 : 1)),
)
// 수신 상태의 한국어 글자. 객체에서 바로 꺼내는 표 찾기 방식입니다.
const statusText = computed(() => ({ connecting: '연결 중', live: '실시간 수신 중', reconnecting: '다시 연결하는 중' })[status.value])
</script>

<template>
  <div class="fleet">
    <header class="fleet__head">
      <p class="hud-label">Control Center</p>
      <h1 class="fleet__title">관제 센터</h1>
      <p class="fleet__lead">
        등록된 탈것{{ frame ? ` ${frame.vehicles.length}대` : '' }}의 주행과 상태를 실시간으로 지켜보고, 문제가 생기면 여기서 바로 조치합니다.
      </p>
      <!-- dl(설명 목록)로 '이름: 값' 쌍을 표시합니다. -->
      <dl v-if="summary && frame" class="fleet__summary">
        <div>
          <dt>수신 상태</dt>
          <!-- 깜박이는 점은 꾸밈이라 숨기고 상태는 글자로 알립니다. -->
          <dd :data-status="status"><span class="fleet__pulse" aria-hidden="true" />{{ statusText }}</dd>
        </div>
        <div>
          <dt>마지막 수신</dt>
          <dd class="tabular">
            <!-- <time datetime>: 기계가 읽는 시각과 사람이 읽는 시각을 함께 둡니다. -->
            <time :datetime="toIsoString(frame.at)">{{ formatClock(frame.at) }}</time>
          </dd>
        </div>
        <div>
          <dt>조치 필요</dt>
          <dd class="tabular">{{ summary.open }}건</dd>
        </div>
        <div>
          <dt>위험 등급</dt>
          <dd class="tabular" :data-critical="summary.critical > 0">{{ summary.critical }}건</dd>
        </div>
        <div>
          <dt>조치 중</dt>
          <dd class="tabular">{{ summary.resolving }}건</dd>
        </div>
      </dl>
    </header>

    <!-- <template v-if>: 감싸는 요소 없이 여러 요소를 한꺼번에 조건부로 그립니다. -->
    <template v-if="frame">
      <FleetTracker :frame="frame" />

      <!-- 분류 필터는 라디오 버튼 묶음(fieldset+legend)이라 화살표 키로 고르고 화면 낭독기가 '분류' 묶음으로 읽습니다. -->
      <fieldset class="fleet__filter">
        <legend>분류</legend>
        <label>
          <input v-model="kind" type="radio" name="fleet-kind" value="all" />
          <span
            >전체 <small class="tabular">{{ frame.vehicles.length }}</small></span
          >
        </label>
        <label v-for="category in categories" :key="category.kind">
          <input v-model="kind" type="radio" name="fleet-kind" :value="category.kind" />
          <span>
            {{ category.label }}
            <small class="tabular">{{ kindCounts.get(category.kind) }}</small>
          </span>
        </label>
      </fieldset>
      <!-- 필터를 바꾸면 결과 수를 화면 낭독기에 알립니다(눈에는 목록이 바뀐 것이 보임). -->
      <p class="visually-hidden" role="status">{{ scopeLabel }} 분류의 탈것 {{ shown.length }}대를 보여 줍니다.</p>

      <div class="fleet__columns">
        <HudPanel class="fleet__queue" labelledby="queue-title">
          <h2 id="queue-title" class="fleet__section-title">조치 대기열</h2>
          <p class="fleet__note">위험 등급부터, 먼저 감지된 순서로 보여 줍니다.</p>
          <ul v-if="queue.length" class="fleet__issue-list">
            <!-- v-for에서 { vehicle, issue }로 바로 구조 분해합니다. key는 항목을 구별하는 고유 값(Vue가 바뀐 항목만 다시 그림) -->
            <li v-for="{ vehicle, issue } in queue" :key="issue.id">
              <p class="hud-label">
                <NuxtLink :to="`/fleet/${vehicle.id}`">{{ MODEL_PROFILES[vehicle.modelId].displayName }}</NuxtLink>
                · {{ vehicle.plate }}
              </p>
              <!-- 조치를 보내면 응답을 바로 화면에 반영합니다(applyAction). -->
              <RemoteActionPanel :vehicle-id="vehicle.id" :vehicle-name="MODEL_PROFILES[vehicle.modelId].displayName" :issue="issue" @success="applyAction" />
            </li>
          </ul>
          <p v-else class="fleet__empty">
            {{
              kind === 'all' ? '지금은 조치할 문제가 없습니다. 모든 탈것이 기준 안에서 달리고 있습니다.' : `${scopeLabel} 분류에는 지금 조치할 문제가 없습니다.`
            }}
          </p>
        </HudPanel>
        <ActionLog :entries="shownLog" />
      </div>

      <section class="fleet__vehicles" aria-labelledby="vehicles-title">
        <h2 id="vehicles-title" class="fleet__section-title">등록 탈것</h2>
        <ul>
          <li v-for="vehicle in shown" :key="vehicle.id">
            <VehicleCard :vehicle="vehicle">
              <!-- VehicleCard의 이름 슬롯에 탈것 상세로 가는 링크를 넣습니다. -->
              <template #title>
                <NuxtLink :to="`/fleet/${vehicle.id}`" class="fleet__card-link">
                  {{ MODEL_PROFILES[vehicle.modelId].displayName }}
                </NuxtLink>
              </template>
            </VehicleCard>
          </li>
        </ul>
      </section>
    </template>
    <!-- 첫 데이터를 받지 못한 경우 -->
    <p v-else role="alert">관제 데이터를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.</p>

    <!-- 위험 등급 문제가 새로 생기면 화면 낭독기에 알립니다(role="alert"). -->
    <LiveAnnouncer :frame="frame" />
  </div>
</template>

<style scoped>
.fleet {
  display: grid;
  gap: var(--space-8);
  max-width: var(--content-max);
  margin: 0 auto;
  padding: var(--space-12) var(--gutter) var(--space-24);
}

.fleet__head {
  display: grid;
  gap: var(--space-3);
}

.fleet__title {
  font-size: clamp(2.5rem, 6vw, 4.5rem);
  font-weight: 800;
  letter-spacing: -0.04em;
}

.fleet__lead {
  max-width: 40rem;
  color: var(--color-text-muted);
}

.fleet__summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  margin: var(--space-4) 0 0;
  border-top: 1px solid var(--color-line);
  border-left: 1px solid var(--color-line);
}

.fleet__summary div {
  padding: var(--space-4);
  border-right: 1px solid var(--color-line);
  border-bottom: 1px solid var(--color-line);
}

.fleet__summary dt {
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

.fleet__summary dd {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-1) 0 0;
  font-family: var(--font-mono);
  font-size: 1.25rem;
}

.fleet__summary dd[data-critical='true'] {
  color: var(--color-critical);
}

/* 수신 상태 점: 실시간이면 천천히 깜박이고, 다시 연결 중이면 경고 색 */
.fleet__pulse {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--color-text-muted);
}

[data-status='live'] .fleet__pulse {
  background: var(--color-nominal);
  animation: pulse 1.6s ease-in-out infinite;
}

[data-status='reconnecting'] .fleet__pulse {
  background: var(--color-warning);
}

@keyframes pulse {
  50% {
    opacity: 0.3;
  }
}

.fleet__filter {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}

.fleet__filter legend {
  float: left;
  width: 100%;
  margin-bottom: var(--space-2);
  font-size: 0.875rem;
  color: var(--color-text-muted);
}

.fleet__filter label {
  position: relative;
}

/* 실제 라디오 입력은 투명하게 칸 전체를 덮어 누르기·키보드는 그대로 받고, 모양은 옆의 span이 그립니다. */
.fleet__filter input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.fleet__filter span {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 2.75rem;
  padding: 0 var(--space-4);
  border: 1px solid var(--color-line-strong);
  font-size: 0.875rem;
}

.fleet__filter small {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--color-text-muted);
}

/* 고른 분류는 진홍으로 채웁니다(+는 바로 다음 형제 선택자). */
.fleet__filter input:checked + span {
  border-color: var(--color-crimson);
  background: var(--color-crimson);
  color: #fff;
}

.fleet__filter input:checked + span small {
  color: #fff;
}

/* 입력은 투명하므로 키보드 초점 표시를 보이는 span에 그립니다. */
.fleet__filter input:focus-visible + span {
  outline: 2px solid var(--color-crimson-text);
  outline-offset: 3px;
}

.fleet__columns {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: var(--space-6);
  align-items: start;
}

/* 좁은 화면(64rem 미만)에서는 대기열과 기록을 한 줄씩 쌓습니다. width < 64rem은 최신 범위 미디어 쿼리 문법입니다. */
@media (width < 64rem) {
  .fleet__columns {
    grid-template-columns: minmax(0, 1fr);
  }
}

.fleet__queue {
  display: grid;
  gap: var(--space-4);
}

.fleet__section-title {
  font-size: 1.5rem;
}

.fleet__note,
.fleet__empty {
  font-size: 0.875rem;
  color: var(--color-text-muted);
}

.fleet__issue-list {
  display: grid;
  gap: var(--space-6);
  margin: 0;
  padding: 0;
  list-style: none;
}

.fleet__issue-list li {
  display: grid;
  gap: var(--space-2);
}

.fleet__issue-list a {
  color: var(--color-text);
}

.fleet__vehicles {
  display: grid;
  gap: var(--space-4);
}

.fleet__vehicles ul {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.fleet__card-link {
  text-decoration: none;
}

.fleet__card-link::after {
  content: '';
  position: absolute;
  inset: 0;
}

.fleet__card-link:hover {
  text-decoration: underline;
}
</style>
