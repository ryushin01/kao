<script setup lang="ts">
// [파일 설명] 지표 이력 패널: 지표·기간(10·30·60분)을 고르면 서버에서 기록을 받아 선 그래프와 기록 표로 보여 줍니다.
// 10초마다 새로 받고, 탭이 숨겨진 동안에는 받지 않습니다.
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { fetchHistory } from '@shared/api'
import type { HistoryResponse, MetricReading } from '@shared/api'
import { downloadCsv, formatNumber, toIsoString, useEventListener } from '@shared/lib'
import { HudButton, HudPanel, LineChart } from '@shared/ui'
import type { ChartThreshold } from '@shared/ui'

// live: 지금 실차 신호가 들어오는 탈것
const props = defineProps<{ vehicleId: string; metrics: MetricReading[]; live?: boolean }>()

const id = useId()
// 고를 수 있는 기간(분). as const라 타입이 10 | 30 | 60이 됩니다.
const RANGES = [10, 30, 60] as const
// 경고 기준이 있는 지표(처음 고를 지표 후보)
const watched = computed(() => props.metrics.filter((metric) => metric.warn !== null))
// 처음에는 기준이 있는 첫 지표, 없으면 첫 지표
const metricKey = ref(watched.value[0]?.key ?? props.metrics[0]?.key ?? 'speed')
// (typeof RANGES)[number]: 배열 원소들의 타입(10 | 30 | 60)
const minutes = ref<(typeof RANGES)[number]>(10)
// 받은 기록. 통째로 바뀌므로 shallowRef
const history = shallowRef<HistoryResponse | null>(null)
const loading = ref(false)
const error = ref('')
// 10초 주기 타이머
let timer: ReturnType<typeof setInterval> | undefined

// 고른 지표의 지금 값과 기준
const metric = computed(() => props.metrics.find((item) => item.key === metricKey.value))
// 그래프에 그릴 경고·위험 기준선
const thresholds = computed<ChartThreshold[]>(() => {
  const current = metric.value
  if (!current) return []
  const list: ChartThreshold[] = []
  if (current.warn !== null) list.push({ value: current.warn, label: `경고 ${formatNumber(current.warn, current.precision)}`, tone: 'warning' })
  if (current.crit !== null) list.push({ value: current.crit, label: `위험 ${formatNumber(current.crit, current.precision)}`, tone: 'critical' })
  return list
})

/**
 * 실차 측정값으로 채운 점이 있으면 몇 점인지 알립니다(나머지는 시뮬레이션).
 * 실차 신호가 들어오는데 이 지표의 측정값이 없으면(장치가 보내지 않는 지표) 시뮬레이션 기준임을 밝힙니다.
 */
const sourceNote = computed(() => {
  const current = history.value
  if (!current) return ''
  if (current.liveSamples === 0) return props.live ? '이 구간에는 이 지표의 실차 측정값이 없어 그래프는 시뮬레이션 기준입니다.' : ''
  if (current.liveSamples === current.samples.length) return '그래프의 모든 점이 실차 측정값입니다.'
  return `그래프 ${current.samples.length}점 가운데 ${current.liveSamples}점이 실차 측정값이고, 나머지는 시뮬레이션입니다.`
})

/** 지금 그림이 어느 지표·기간의 것인지 */
let shownKey = ''
// 보내는 중인 요청의 취소 손잡이
let inflight: AbortController | null = null

/** 고른 지표·기간의 기록을 받습니다. */
async function load() {
  // 고른 지표·기간이 바뀌거나 다시 받으면 먼저 보낸 요청은 취소합니다(늦게 온 옛 응답이 새 그림을 덮지 않게).
  inflight?.abort()
  const request = new AbortController()
  inflight = request
  const key = `${metricKey.value}:${minutes.value}`
  loading.value = true
  try {
    const result = await fetchHistory(props.vehicleId, metricKey.value, minutes.value, request.signal)
    // 취소한 요청이 그래도 끝까지 왔으면(테스트의 가짜 요청 등) 버립니다.
    if (request.signal.aborted) return
    history.value = result
    shownKey = key
    error.value = ''
  } catch (cause) {
    // 취소해서 난 오류는 사용자에게 알릴 일이 아닙니다.
    if (request.signal.aborted) return
    // 다른 지표의 그림이 남아 오해하지 않도록, 고른 것이 바뀐 뒤 실패하면 그림을 지웁니다.
    if (shownKey !== key) history.value = null
    error.value = cause instanceof Error ? cause.message : '기록을 불러오지 못했습니다.'
  } finally {
    // 마지막 요청일 때만 '불러오는 중'을 끕니다(앞선 요청이 늦게 끝나 새 요청의 상태를 끄지 않게).
    if (inflight === request) {
      inflight = null
      loading.value = false
    }
  }
}

// 화면이 보이지 않는 동안에는 다시 받지 않고, 다시 보이면 바로 받습니다.
useEventListener(
  () => document,
  'visibilitychange',
  () => {
    if (document.visibilityState === 'visible') void load()
  },
)

onMounted(() => {
  void load()
  // 10초마다 새로 그립니다. 다시 받는 동안에는 이전 그림을 흐리게 둡니다.
  timer = setInterval(() => {
    if (document.visibilityState !== 'hidden') void load()
  }, 10_000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  inflight?.abort()
})
// 지표나 기간을 바꾸면 바로 다시 받습니다.
watch([metricKey, minutes], load)

/** 지금 그래프에 보이는 기록을 CSV 파일로 내려받습니다(관제 보고용). 서버에 다시 묻지 않아 오프라인에서도 됩니다. */
function exportCsv() {
  const current = history.value
  const shown = metric.value
  if (!current || !shown) return
  // 시각은 기계가 읽는 ISO 8601(UTC)로 적어 표 계산 프로그램이 날짜로 알아보게 하고, 값은 화면 표시와 같은 자릿수로 맞춥니다.
  const rows = current.samples.map((sample) => [toIsoString(sample.at), Number(sample.value.toFixed(shown.precision))])
  // 파일 이름에 탈것·지표·기간을 넣어 여러 번 받아도 구별됩니다.
  downloadCsv(`kao-${props.vehicleId}-${shown.key}-${minutes.value}min.csv`, ['시각(UTC)', `${shown.label}(${shown.unit})`], rows)
}
</script>

<template>
  <HudPanel class="history" :labelledby="`${id}-title`">
    <h2 :id="`${id}-title`" class="history__title">지표 이력</h2>
    <div class="history__filters">
      <div class="history__field">
        <label :for="`${id}-metric`">지표</label>
        <div class="history__select">
          <!-- 네이티브 <select>라 키보드·화면 낭독기가 그대로 동작합니다. 화살표 그림만 직접 그립니다(아래 svg). -->
          <select :id="`${id}-metric`" v-model="metricKey">
            <option v-for="item in metrics" :key="item.key" :value="item.key">{{ item.label }}</option>
          </select>
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M3.5 6 8 10.5 12.5 6" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </div>
      </div>
      <!-- 기간은 라디오 버튼 묶음 -->
      <fieldset class="history__range">
        <legend>기간</legend>
        <label v-for="range in RANGES" :key="range">
          <input v-model="minutes" type="radio" :name="`${id}-range`" :value="range" />
          <span>최근 {{ range }}분</span>
        </label>
      </fieldset>
      <!-- 기록을 받기 전에는 내려받을 것이 없어 잠급니다. -->
      <HudButton size="sm" :disabled="!history" @click="exportCsv">CSV로 내려받기</HudButton>
    </div>
    <p v-if="sourceNote" class="history__note">{{ sourceNote }}</p>
    <!-- 알림 영역은 처음부터 두고 내용만 바꿔야 화면 낭독기가 고르게 읽습니다. 비어 있는 동안은 간격만 지웁니다. -->
    <div class="history__live">
      <p role="alert" class="history__error">{{ error }}</p>
    </div>
    <LineChart
      v-if="metric && history"
      :samples="history.samples"
      :label="`${metric.label} 이력`"
      :unit="metric.unit"
      :precision="metric.precision"
      :thresholds="thresholds"
      :direction="metric.direction"
      :loading="loading"
    />
    <p v-else-if="!error" class="history__note">기록을 불러오는 중입니다.</p>
  </HudPanel>
</template>

<style scoped>
.history {
  display: grid;
  gap: var(--space-4);
}

.history__title {
  font-size: 1.5rem;
}

.history__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: var(--space-4);
}

.history__field {
  display: grid;
  gap: var(--space-1);
  font-size: 0.875rem;
}

/*
  셀렉트 좌우 간격: 화살표와 칸 오른쪽 끝 사이를 글자와 칸 왼쪽 끝 사이(테두리 1px + 안쪽 여백)와 같게 둡니다.
  appearance: none으로 브라우저 기본 화살표를 지우고 직접 그린 화살표를 겹칩니다.
*/
.history__select {
  position: relative;
}

.history__select select {
  appearance: none;
  width: 100%;
  min-height: 2.75rem;
  padding: 0 calc(var(--space-3) + 1rem + var(--space-2)) 0 var(--space-3);
  border: 1px solid var(--color-line-strong);
  border-radius: 0;
  background: var(--color-surface-raised);
}

.history__select svg {
  position: absolute;
  top: 50%;
  right: calc(var(--space-3) + 1px);
  width: 1rem;
  height: 1rem;
  translate: 0 -50%;
  pointer-events: none;
}

.history__range {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: 0;
}

.history__range legend {
  float: left;
  width: 100%;
  margin-bottom: var(--space-1);
  font-size: 0.875rem;
}

.history__range label {
  position: relative;
}

.history__range input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.history__range span {
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-line-strong);
  font-size: 0.8125rem;
}

.history__range input:checked + span {
  border-color: var(--color-crimson);
  background: var(--color-crimson);
  color: #fff;
}

.history__range input:focus-visible + span {
  outline: 2px solid var(--color-crimson-text);
  outline-offset: 3px;
}

.history__live {
  margin-top: calc(var(--space-4) * -1);
}

.history__live p:not(:empty) {
  margin-top: var(--space-4);
}

.history__error {
  color: var(--color-critical);
}

.history__note {
  color: var(--color-text-muted);
}
</style>
