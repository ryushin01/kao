<script setup lang="ts">
// [파일 설명] 3D 관제 지도 위젯: 카메라 시점 고르기(전체·탈것별), 3D 지도와 HTML 이름표, 출처, 같은 내용의 주행 위치 표.
// 3D 지도는 화면 가까이 올 때 받습니다(useLazyScene). 지도를 볼 수 없는 사람을 위해 같은 정보를 표(대체 콘텐츠)로 늘 함께 보여 줍니다.
import { computed, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue'
import type { FleetFrame } from '@shared/api'
import { HEALTH_LABELS } from '@shared/api'
import { findRoute } from '@shared/config'
import { formatNumber, formatPercent, useLazyScene, useMotion } from '@shared/lib'
import { HudButton, HudPanel, StatusBadge } from '@shared/ui'
import { MODEL_PROFILES } from '@entities/vehicle'
import { MAP_PLACES } from '../config/places'
import { describeLocation } from '../lib/describe-location'
import { layoutLabels } from '../lib/label-layout'

// initialFollow: 처음 따라갈 탈것('all'이면 전체 보기), title: 패널 제목
const { frame, initialFollow = 'all', title = '미니어처 관제 지도' } = defineProps<{ frame: FleetFrame; initialFollow?: string; title?: string }>()

const id = useId()
const canvas = useTemplateRef('canvas')
// 이름표 요소들(탈것 id 또는 place:지명 id → 요소). 3D 장면이 프레임마다 위치를 옮깁니다.
const labels = ref<Record<string, HTMLElement | null>>({})
// 카메라 시점(라디오 버튼과 v-model로 이어짐)
const follow = ref<string>(initialFollow)
const { paused } = useMotion()

const vehicles = computed(() => frame.vehicles)
const gpsCount = computed(() => vehicles.value.filter((vehicle) => vehicle.gps !== null).length)
// 캔버스의 대체 글자: 지도에 무엇이 있는지와 실제 위치는 아래 표에 있음을 알립니다.
const description = computed(
  () =>
    `서울 도심 관제 지도. 광화문·남산·한강·여의도의 실제 도로와 높은 건물 사이를 ${vehicles.value.length}대의 미니어처가 각자의 경로로 달리고 있습니다. ` +
    (gpsCount.value > 0 ? `실차 GPS로 위치를 받는 ${gpsCount.value}대는 실제 위치에, 나머지는 ` : '') +
    `움직임이 보이도록 실제보다 ${frame.timeScale}배 빠르게 움직이며, 실제 위치와 상태는 지도 아래 표에 있습니다.`,
)
/**
 * 실차 GPS가 경로 밖이면 바퀴 수·진행률은 시뮬레이션 값이라 표에 내지 않고, 실제 위치를 지명 기준으로 알립니다.
 * FleetFrame['vehicles'][number]: 배열 원소 하나의 타입
 */
const offRoute = (vehicle: FleetFrame['vehicles'][number]) => vehicle.gps !== null && !vehicle.gps.onRoute
// 표의 '위치 기준' 칸 글자
const positionLabel = (vehicle: FleetFrame['vehicles'][number]) => {
  if (vehicle.positionSource === 'gps') return 'GPS'
  return vehicle.gps ? `GPS 경로 밖: ${describeLocation(vehicle.gps.lat, vehicle.gps.lng)}` : '시뮬레이션'
}

/**
 * 이름표 크기(px). 글자(속도·상태)가 바뀌어 크기가 달라질 때만 ResizeObserver로 다시 잽니다.
 * 프레임마다 offsetWidth를 읽으면 브라우저가 레이아웃을 다시 계산해(강제 동기 레이아웃) 느려지므로 기억해 둡니다.
 */
const labelSizes = new Map<string, { width: number; height: number }>()
// WeakMap: 요소가 사라지면 항목도 저절로 지워지는 Map(메모리 누수 방지)
const labelKeys = new WeakMap<Element, string>()
let sizeObserver: ResizeObserver | null = null

// 함수 ref: :ref에 함수를 주면 Vue가 요소가 붙을 때 요소를, 떨어질 때 null을 넘겨 부릅니다. 이름표마다 크기 관찰을 걸고 뗍니다.
const setLabel = (key: string) => (el: unknown) => {
  const element = el instanceof HTMLElement ? el : null
  const previous = labels.value[key]
  if (previous === element) return
  if (previous) sizeObserver?.unobserve(previous)
  labels.value[key] = element
  labelSizes.delete(key)
  if (!element) return
  // 관찰자는 처음 필요할 때 하나만 만들어 모든 이름표가 함께 씁니다.
  sizeObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = entry.target
      const key = labelKeys.get(target)
      if (key && target instanceof HTMLElement) labelSizes.set(key, { width: target.offsetWidth, height: target.offsetHeight })
    }
  })
  labelKeys.set(element, key)
  sizeObserver.observe(element)
}

// 기억한 크기가 없으면 한 번만 재서 기억합니다.
const labelSize = (key: string) => {
  let size = labelSizes.get(key)
  if (!size) {
    const label = labels.value[key]
    size = { width: label?.offsetWidth ?? 0, height: label?.offsetHeight ?? 0 }
    labelSizes.set(key, size)
  }
  return size
}

// 화면 가까이 오면 지도 장면 코드를 받아 만들고, 이름표 위치 계산과 탈것 고르기를 연결합니다.
const { scene, drawable, stale } = useLazyScene(
  canvas,
  () => import('../lib/tracker-scene'),
  ({ createTrackerScene }, element) => {
    const created = createTrackerScene({
      canvas: element,
      frame,
      playing: !paused.value,
      onProject(points, view) {
        // 탈것 이름표는 미니어처 위에 두고 서로 겹치면 위나 옆으로 비켜 세워 선으로 잇고, 지명은 이름표와 겹치면 숨깁니다.
        // Vue의 반응형을 거치지 않고 style을 직접 바꿔 매 프레임 다시 그리기(렌더) 없이 움직입니다.
        for (const placement of layoutLabels(points, labelSize, follow.value === 'all' ? null : follow.value, view)) {
          const label = labels.value[placement.id]
          if (!label) continue
          label.style.transform = `translate(${placement.left.toFixed(1)}px, ${placement.top.toFixed(1)}px)`
          label.style.opacity = placement.shown ? '1' : '0'
          if (placement.id.startsWith('place:')) continue
          const { dx, dy } = placement.leader
          // 연결선의 길이·각도를 CSS 변수로 넘깁니다(::after가 그림).
          label.style.setProperty('--leader-length', `${Math.hypot(dx, dy).toFixed(1)}px`)
          label.style.setProperty('--leader-angle', `${((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1)}deg`)
        }
      },
      onPick(vehicleId) {
        follow.value = vehicleId
      },
    })
    // 처음부터 따라갈 탈것이 있으면 그 시점으로 시작합니다.
    if (follow.value !== 'all') created.setFollow(follow.value)
    return created
  },
)

const reload = () => window.location.reload()

// 새 프레임이 오면 장면에 넣습니다(0.5초마다).
watch(
  () => frame,
  (next) => scene.value?.setFrame(next),
)
watch(follow, (value) => scene.value?.setFollow(value === 'all' ? null : value))
watch(paused, (value) => scene.value?.setPlaying(!value))

// 이름표 크기 관찰을 멈춥니다(장면 정리는 useLazyScene이 함).
onBeforeUnmount(() => sizeObserver?.disconnect())
</script>

<template>
  <HudPanel class="tracker" :labelledby="`${id}-title`">
    <div class="tracker__head">
      <div>
        <p class="hud-label">Live Tracking · 지도 {{ frame.timeScale }}배속</p>
        <h2 :id="`${id}-title`" class="tracker__title">{{ title }}</h2>
      </div>
      <!-- 카메라 시점은 라디오 버튼 묶음이라 키보드로도 고를 수 있습니다. -->
      <fieldset class="tracker__follow">
        <legend class="hud-label">카메라 시점</legend>
        <label>
          <input v-model="follow" type="radio" :name="`${id}-follow`" value="all" />
          <span>전체</span>
        </label>
        <label v-for="vehicle in vehicles" :key="vehicle.id">
          <input v-model="follow" type="radio" :name="`${id}-follow`" :value="vehicle.id" />
          <span>{{ MODEL_PROFILES[vehicle.modelId].shortName }}</span>
        </label>
      </fieldset>
    </div>

    <div class="tracker__stage">
      <!-- 3D 지도(그림 하나로 읽힘) -->
      <canvas v-if="drawable" ref="canvas" class="tracker__canvas" role="img" :aria-label="description" />
      <p v-else-if="stale" class="tracker__fallback">
        새 버전이 배포되어 3D 지도를 불러오지 못했습니다. 새로 고치면 다시 보입니다. 위치는 아래 표에서 확인할 수 있습니다.
        <HudButton size="sm" class="tracker__reload" @click="reload">새로 고침</HudButton>
      </p>
      <p v-else class="tracker__fallback">이 브라우저에서는 3D 지도를 그릴 수 없습니다(WebGL 미지원). 아래 표에서 위치를 확인해 주세요.</p>
      <!-- 이름표는 꾸밈이라 화면 낭독기에서 숨깁니다(같은 정보가 표에 있음). -->
      <div v-if="drawable" class="tracker__labels" aria-hidden="true">
        <span v-for="place in MAP_PLACES" :key="place.id" :ref="setLabel(`place:${place.id}`)" class="tracker__place">{{ place.name }}</span>
        <div
          v-for="vehicle in vehicles"
          :key="vehicle.id"
          :ref="setLabel(vehicle.id)"
          class="tracker__label"
          :data-health="vehicle.health"
          :data-active="follow === vehicle.id"
        >
          <strong>{{ MODEL_PROFILES[vehicle.modelId].shortName }}</strong>
          <span class="tabular">{{ formatNumber(vehicle.speed) }} km/h</span>
          <span v-if="vehicle.health !== 'nominal'">{{ HEALTH_LABELS[vehicle.health] }}</span>
        </div>
      </div>
      <div class="tracker__footer">
        <!-- 지도 데이터 출처는 OpenStreetMap 재단 지침대로 지도 위에 둡니다(다른 자료의 출처는 README). -->
        <p v-if="drawable" class="tracker__attribution">지도 데이터 <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap 기여자</a></p>
        <!-- 조작 안내는 마우스·터치용이라 숨기고, 키보드 사용자는 위의 시점 버튼과 표를 씁니다. -->
        <p class="tracker__hint hud-label" aria-hidden="true">끌어서 회전 · 휠로 확대 · 탈것을 누르면 따라가기</p>
      </div>
    </div>

    <!-- 주행 위치 표: 3D 지도의 대체 콘텐츠. 스크롤되는 영역이라 키보드 초점과 이름을 줍니다. -->
    <div class="tracker__table-wrap" role="region" :aria-labelledby="`${id}-caption`" tabindex="0">
      <table class="tracker__table">
        <caption :id="`${id}-caption`" class="hud-label">
          주행 위치 표(실제 속도·GPS 기준)
        </caption>
        <thead>
          <tr>
            <th scope="col">탈것</th>
            <th scope="col">경로</th>
            <th scope="col">위치 기준</th>
            <th scope="col">바퀴(정각부터)</th>
            <th scope="col">진행</th>
            <th scope="col">속도</th>
            <th scope="col">상태</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="vehicle in vehicles" :key="vehicle.id">
            <th scope="row">{{ MODEL_PROFILES[vehicle.modelId].displayName }}</th>
            <td>{{ findRoute(vehicle.routeId).name }}</td>
            <td>{{ positionLabel(vehicle) }}</td>
            <td class="tabular">{{ offRoute(vehicle) ? '—' : vehicle.lap }}</td>
            <td class="tabular">{{ offRoute(vehicle) ? '—' : formatPercent(vehicle.progress) }}</td>
            <td class="tabular">
              {{ formatNumber(vehicle.speed) }} km/h
              <span v-if="vehicle.speedCap" class="tracker__cap">(제한 {{ vehicle.speedCap }})</span>
            </td>
            <td><StatusBadge :state="vehicle.health" /></td>
          </tr>
        </tbody>
      </table>
    </div>
  </HudPanel>
</template>

<style scoped>
.tracker {
  display: grid;
  gap: var(--space-6);
}

.tracker__head {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: var(--space-4);
}

.tracker__title {
  font-size: clamp(1.5rem, 3vw, 2rem);
}

.tracker__follow {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}

.tracker__follow legend {
  float: left;
  width: 100%;
  margin-bottom: var(--space-2);
}

.tracker__follow label {
  position: relative;
  cursor: pointer;
}

.tracker__follow input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.tracker__follow span {
  display: inline-flex;
  align-items: center;
  min-height: 2.25rem;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-line-strong);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.06em;
}

.tracker__follow input:checked + span {
  border-color: var(--color-crimson-text);
  background: var(--color-crimson);
  color: #fff;
}

.tracker__follow input:focus-visible + span {
  outline: 2px solid var(--color-crimson-text);
  outline-offset: 3px;
}

.tracker__stage {
  position: relative;
  height: clamp(22rem, 62vh, 40rem);
  overflow: hidden;
  border: 1px solid var(--color-line);
  background: radial-gradient(ellipse at 50% 40%, #1a0505, #000 70%);
}

.tracker__canvas {
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;
}

.tracker__canvas:active {
  cursor: grabbing;
}

.tracker__fallback {
  padding: var(--space-8);
  color: var(--color-text-muted);
}

.tracker__reload {
  display: flex;
  margin-top: var(--space-4);
}

.tracker__labels {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.tracker__label {
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  padding: 0.25rem 0.5rem;
  border-left: 2px solid var(--color-text);
  background: rgb(0 0 0 / 72%);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  line-height: 1.35;
  white-space: nowrap;
  opacity: 0;
  transition: opacity 0.2s;
  will-change: transform;
}

.tracker__place {
  position: absolute;
  top: 0;
  left: 0;
  padding: 0 var(--space-1);
  font-size: 0.6875rem;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
  text-shadow:
    0 0 4px #000,
    0 0 2px #000;
  white-space: nowrap;
  opacity: 0;
}

/* 다른 이름표를 피해 비켜 섰을 때 이름표 아래 가운데에서 미니어처까지 잇는 선 */
.tracker__label::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 50%;
  width: var(--leader-length, 0);
  height: 1px;
  background: currentcolor;
  opacity: 0.6;
  transform: rotate(var(--leader-angle, 90deg));
  transform-origin: 0 50%;
}

.tracker__label strong {
  font-size: 0.75rem;
}

.tracker__label[data-health='warning'] {
  border-color: var(--color-warning);
}

.tracker__label[data-health='critical'] {
  border-color: var(--color-critical);
  color: #fff;
}

.tracker__label[data-active='true'] {
  background: var(--color-crimson);
}

/* 지도 아래쪽 한 줄: 왼쪽에 지도 데이터 출처, 오른쪽에 조작 안내. 좁으면 안내가 위 줄로 접힙니다. */
.tracker__footer {
  position: absolute;
  right: var(--space-3);
  bottom: var(--space-2);
  left: var(--space-3);
  display: flex;
  flex-wrap: wrap-reverse;
  align-items: end;
  justify-content: space-between;
  gap: var(--space-1) var(--space-4);
  pointer-events: none;
}

.tracker__attribution {
  margin: 0;
  padding: 0 var(--space-2);
  font-size: 0.6875rem;
  color: var(--color-text-muted);
  background: rgb(0 0 0 / 65%);
  pointer-events: auto;
}

.tracker__attribution a {
  /* 누르기 쉬운 높이(바닥글 출처 링크와 같게) */
  display: inline-block;
  padding-block: 0.375rem;
  color: var(--color-text);
  text-underline-offset: 0.2em;
}

/* 밝은 큰길 위에 겹쳐도 글자 대비(4.5:1 이상)가 유지되도록 출처처럼 어두운 바탕을 깝니다. */
.tracker__hint {
  margin: 0 0 var(--space-1) auto;
  padding: 0 var(--space-2);
  font-size: 0.6875rem;
  background: rgb(0 0 0 / 65%);
}

.tracker__table-wrap {
  overflow-x: auto;
}

.tracker__table {
  width: 100%;
  min-width: 36rem;
  border-collapse: collapse;
  font-size: 0.875rem;
}

.tracker__table caption {
  margin-bottom: var(--space-2);
  text-align: left;
}

.tracker__table th,
.tracker__table td {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--color-line);
  text-align: left;
}

.tracker__table thead th {
  font-weight: 500;
  color: var(--color-text-muted);
}

.tracker__cap {
  color: var(--color-warning);
}
</style>
