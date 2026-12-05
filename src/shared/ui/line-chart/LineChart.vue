<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, useId } from 'vue'
import { formatClock, formatNumber, toIsoString, useMotion } from '../../lib'
import { buildChartOption, FALLBACK_THEME, STATUS_LABEL, statusOf } from './chart-option'
import type { ChartDirection, ChartSample, ChartTheme, ChartThreshold } from './chart-option'

/**
 * 계열 하나짜리 시계열 선 그래프(Apache ECharts).
 * - 2px 선, 마지막 값 직접 라벨, 1px 격자. 선은 경고·위험 구간에서 상태 색으로 바뀝니다(visualMap).
 * - 기준선은 상태 색 선(경고 점선, 위험 실선) + 글자 라벨(markLine). 색만으로 구분하지 않습니다.
 * - 툴팁: 포인터와 키보드(←·→·PageUp·PageDown·Home·End·Esc). 시간 축 확대: 아래 막대, Ctrl+휠, 두 손가락.
 * - 같은 값을 아래 표로도 보여 줍니다(관제 지도의 표 대체와 같은 방식). ECharts aria도 켭니다.
 * ECharts는 이 그래프를 마운트한 뒤에야 받습니다(서버 렌더링·첫 화면에 넣지 않음).
 */
const props = withDefaults(
  defineProps<{
    samples: ChartSample[]
    label: string
    unit: string
    precision?: number
    thresholds?: ChartThreshold[]
    direction?: ChartDirection
    loading?: boolean
  }>(),
  { precision: 0, thresholds: () => [], direction: 'high', loading: false },
)

const LineChartCanvas = defineAsyncComponent(() => import('./LineChartCanvas.vue'))

const id = useId()
const { paused } = useMotion()
const mounted = ref(false)
const theme = ref<ChartTheme>(FALLBACK_THEME)
const active = ref<number | null>(null)
const keyboardText = ref('')

/** KAO 토큰을 읽습니다. SVG 속성에는 CSS 변수를 쓸 수 없습니다. */
function readTheme(): ChartTheme {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    text: token('--color-text', FALLBACK_THEME.text),
    muted: token('--color-text-muted', FALLBACK_THEME.muted),
    line: token('--color-line', FALLBACK_THEME.line),
    lineStrong: token('--color-line-strong', FALLBACK_THEME.lineStrong),
    surface: token('--color-surface', FALLBACK_THEME.surface),
    warning: token('--color-warning', FALLBACK_THEME.warning),
    critical: token('--color-critical', FALLBACK_THEME.critical),
    accent: token('--color-crimson', FALLBACK_THEME.accent),
    fontMono: token('--font-mono', FALLBACK_THEME.fontMono),
  }
}

onMounted(() => {
  theme.value = readTheme()
  mounted.value = true
})

const lastIndex = computed(() => props.samples.length - 1)
const last = computed(() => props.samples[lastIndex.value])
const format = (value: number) => `${formatNumber(value, props.precision)}${props.unit}`
const statusText = (value: number) => STATUS_LABEL[statusOf(value, props.thresholds, props.direction)]

const summary = computed(() => {
  if (!props.samples.length || !last.value) return `${props.label} 기록이 아직 없습니다.`
  const values = props.samples.map((sample) => sample.value)
  const first = props.samples[0]
  const limits = props.thresholds.length ? ` 기준선: ${props.thresholds.map((item) => `${item.label}${props.unit}`).join(', ')}.` : ''
  return `${props.label} 그래프. ${first ? formatClock(first.at) : ''}부터 ${formatClock(last.value.at)}까지, 최저 ${format(Math.min(...values))}, 최고 ${format(Math.max(...values))}, 마지막 ${format(last.value.value)}.${limits}`
})

const option = computed(() =>
  buildChartOption({
    samples: props.samples,
    label: props.label,
    unit: props.unit,
    precision: props.precision,
    thresholds: props.thresholds,
    direction: props.direction,
    summary: summary.value,
    theme: theme.value,
    animate: !paused.value,
  }),
)

function onKey(event: KeyboardEvent) {
  if (!props.samples.length) return
  const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[event.key]
  let next: number | null = active.value ?? lastIndex.value
  if (step) next += step
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = lastIndex.value
  else if (event.key === 'Escape') next = null
  else return
  event.preventDefault()
  active.value = next === null ? null : Math.min(lastIndex.value, Math.max(0, next))
  const sample = active.value === null ? null : props.samples[active.value]
  keyboardText.value = sample ? `${formatClock(sample.at)} ${format(sample.value)} ${statusText(sample.value)}` : ''
}

function onBlur() {
  active.value = null
  keyboardText.value = ''
}
</script>

<template>
  <figure class="chart" :class="{ 'chart--loading': loading }">
    <!-- 화살표 키로 시각을 옮기며 값을 읽으므로 slider 역할을 줍니다. 읽어 줄 값은 aria-valuetext와 아래의 알림 영역에 있습니다. -->
    <div
      class="chart__plot"
      tabindex="0"
      role="slider"
      :aria-label="`${label} 그래프. 화살표 키로 시각을 옮기며 값을 읽을 수 있습니다.`"
      :aria-describedby="`${id}-summary`"
      aria-orientation="horizontal"
      :aria-valuemin="0"
      :aria-valuemax="Math.max(0, lastIndex)"
      :aria-valuenow="active ?? lastIndex"
      :aria-valuetext="keyboardText || summary"
      @keydown="onKey"
      @blur="onBlur"
    >
      <LineChartCanvas v-if="mounted" :option="option" :active-index="active" />
    </div>
    <p class="visually-hidden" aria-live="polite">{{ keyboardText }}</p>
    <figcaption :id="`${id}-summary`" class="chart__caption">{{ summary }}</figcaption>
    <div class="chart__table-wrap" role="region" tabindex="0" :aria-labelledby="`${id}-table`">
      <table class="chart__table">
        <caption :id="`${id}-table`">
          {{
            label
          }}
          기록 표
        </caption>
        <thead>
          <tr>
            <th scope="col">시각</th>
            <th scope="col">값({{ unit }})</th>
            <th scope="col">상태</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="sample in samples" :key="sample.at">
            <th scope="row">
              <time :datetime="toIsoString(sample.at)" class="tabular">{{ formatClock(sample.at) }}</time>
            </th>
            <td class="tabular">{{ formatNumber(sample.value, precision) }}</td>
            <td>{{ statusText(sample.value) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </figure>
</template>

<style scoped>
.chart {
  display: grid;
  gap: var(--space-3);
  margin: 0;
  transition: opacity 0.2s;
}

.chart--loading .chart__plot {
  opacity: 0.55;
}

/* ECharts를 받기 전(서버 렌더링 포함)에도 같은 높이를 잡아 둬 화면이 밀리지 않게 합니다. */
.chart__plot {
  position: relative;
  min-width: 0;
  height: 18rem;
  overflow: hidden;
}

.chart__plot:focus-visible {
  outline-offset: 4px;
}

.chart__caption {
  font-size: 0.8125rem;
  color: var(--color-text-muted);
}

.chart__table-wrap {
  max-height: 16rem;
  overflow: auto;
}

.chart__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.8125rem;
}

.chart__table caption {
  padding-bottom: var(--space-2);
  text-align: left;
  font-size: 0.875rem;
}

.chart__table th,
.chart__table td {
  padding: var(--space-1) var(--space-3);
  border-bottom: 1px solid var(--color-line);
  text-align: left;
  font-weight: 400;
}

.chart__table thead th {
  position: sticky;
  top: 0;
  background: var(--color-surface-raised);
  color: var(--color-text-muted);
}
</style>
