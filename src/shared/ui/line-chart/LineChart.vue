<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, useId } from 'vue'
import { formatClock, formatNumber, toIsoString, useMotion } from '../../lib'
import { buildChartOption, FALLBACK_THEME, STATUS_LABEL, statusOf } from './chart-option'
import type { ChartDirection, ChartSample, ChartTheme, ChartThreshold } from './chart-option'

// [파일 설명] 계열 하나짜리 시계열 선 그래프(Apache ECharts)입니다.
// - 2px 선, 마지막 값 직접 라벨, 1px 격자. 선은 경고·위험 구간에서 상태 색으로 바뀝니다(visualMap).
// - 기준선은 상태 색 선(경고 점선, 위험 실선) + 글자 라벨(markLine). 색만으로 구분하지 않습니다.
// - 툴팁: 포인터와 키보드(←·→·PageUp·PageDown·Home·End·Esc). 시간 축 확대: 아래 막대, Ctrl+휠, 두 손가락.
// - 같은 값을 아래 표로도 보여 줍니다(관제 지도의 표 대체와 같은 방식). ECharts aria도 켭니다.
// ECharts는 이 그래프를 마운트한 뒤에야 받습니다(서버 렌더링·첫 화면에 넣지 않음).
// props 구조 분해: thresholds = []처럼 배열 기본값을 적어도 컴파일러가 렌더마다 새 배열을 만드는 함수로 바꿔 줍니다.
const {
  samples,
  label,
  unit,
  precision = 0,
  thresholds = [],
  direction = 'high',
  loading = false,
} = defineProps<{
  samples: ChartSample[]
  label: string
  unit: string
  precision?: number
  thresholds?: ChartThreshold[]
  direction?: ChartDirection
  loading?: boolean
}>()

// defineAsyncComponent: 처음 그릴 때 import()로 받아 오는 비동기 컴포넌트. ECharts(수백 KB)를 별도 파일로 떼어 냅니다.
const LineChartCanvas = defineAsyncComponent(() => import('./LineChartCanvas.vue'))

// useId(): 서버와 브라우저에서 같은 고유 id를 만듭니다(aria 속성으로 요소를 잇는 데 씀).
const id = useId()
const { paused } = useMotion()
// 마운트 전(서버 렌더링 포함)에는 그래프 본체를 그리지 않습니다.
const mounted = ref(false)
// 그래프 색. 마운트하면 CSS 변수에서 읽은 실제 값으로 바꿉니다.
const theme = ref<ChartTheme>(FALLBACK_THEME)
// 키보드로 고른 점의 번호(null이면 고르지 않음)
const active = ref<number | null>(null)
// 키보드로 고른 점을 화면 낭독기에 읽어 줄 문장
const keyboardText = ref('')

/** KAO 디자인 토큰(CSS 변수)을 읽습니다. ECharts는 SVG 속성에 색을 직접 넣어서 var(--…)를 쓸 수 없기 때문입니다. */
function readTheme(): ChartTheme {
  const style = getComputedStyle(document.documentElement)
  // 변수가 비어 있으면(테스트 환경 등) 대체 색을 씁니다.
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

// 마지막 점의 번호와 값
const lastIndex = computed(() => samples.length - 1)
const last = computed(() => samples[lastIndex.value])
// 값을 '숫자+단위'로
const format = (value: number) => `${formatNumber(value, precision)}${unit}`
// 값의 상태(정상·경고·위험) 글자
const statusText = (value: number) => STATUS_LABEL[statusOf(value, thresholds, direction)]

// 그래프 전체를 한 문장으로 요약(화면 낭독기와 그림 아래 설명에 씀)
const summary = computed(() => {
  if (!samples.length || !last.value) return `${label} 기록이 아직 없습니다.`
  const values = samples.map((sample) => sample.value)
  const first = samples[0]
  const limits = thresholds.length ? ` 기준선: ${thresholds.map((item) => `${item.label}${unit}`).join(', ')}.` : ''
  return `${label} 그래프. ${first ? formatClock(first.at) : ''}부터 ${formatClock(last.value.at)}까지, 최저 ${format(Math.min(...values))}, 최고 ${format(Math.max(...values))}, 마지막 ${format(last.value.value)}.${limits}`
})

// ECharts 설정 객체. 넣는 값 중 하나라도 바뀌면 다시 만들고, VChart가 바뀐 부분만 다시 그립니다.
const option = computed(() =>
  buildChartOption({
    samples,
    label,
    unit,
    precision,
    thresholds,
    direction,
    summary: summary.value,
    theme: theme.value,
    // 동작 줄이기 중이면 그래프 애니메이션을 끕니다.
    animate: !paused.value,
  }),
)

// 그래프에 초점이 있을 때 키보드로 점을 고릅니다.
function onKey(event: KeyboardEvent) {
  if (!samples.length) return
  // 키마다 움직일 칸 수. 객체에서 바로 찾아 if를 줄입니다.
  const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[event.key]
  // 아직 고른 점이 없으면 마지막 점에서 시작합니다.
  let next: number | null = active.value ?? lastIndex.value
  if (step) next += step
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = lastIndex.value
  else if (event.key === 'Escape') next = null
  // 다른 키(Tab 등)는 브라우저 기본 동작에 맡깁니다.
  else return
  // 화살표 키로 페이지가 스크롤되지 않게 막습니다.
  event.preventDefault()
  // 처음·끝을 넘지 않게 자릅니다.
  active.value = next === null ? null : Math.min(lastIndex.value, Math.max(0, next))
  const sample = active.value === null ? null : samples[active.value]
  keyboardText.value = sample ? `${formatClock(sample.at)} ${format(sample.value)} ${statusText(sample.value)}` : ''
}

// 초점이 떠나면 고른 점과 툴팁을 지웁니다.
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
      <!-- 마운트한 뒤에만 그래프 본체를 붙입니다(그 전에는 같은 높이의 빈 상자). -->
      <LineChartCanvas v-if="mounted" :option="option" :active-index="active" />
    </div>
    <!-- aria-live="polite": 내용이 바뀌면 화면 낭독기가 하던 말을 마친 뒤 읽어 줍니다. -->
    <p class="visually-hidden" aria-live="polite">{{ keyboardText }}</p>
    <figcaption :id="`${id}-summary`" class="chart__caption">{{ summary }}</figcaption>
    <!-- 표가 길어 스크롤되므로 키보드로도 스크롤할 수 있게 tabindex="0"과 이름(region)을 줍니다. -->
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
          <!-- 그래프와 같은 값을 표로도 보여 줍니다(그래프를 볼 수 없는 사람을 위한 대체 콘텐츠). -->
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

  /* 다시 받는 동안 흐리게 바뀌는 효과 */
  transition: opacity 0.2s;
}

.chart--loading .chart__plot {
  opacity: 0.55;
}

/* ECharts를 받기 전(서버 렌더링 포함)에도 같은 높이를 잡아 둬 화면이 밀리지 않게 합니다(CLS 방지). */
.chart__plot {
  position: relative;
  min-width: 0;
  height: 18rem;
  overflow: hidden;
}

.chart__plot:focus-visible {
  /* 초점 외곽선을 그래프에서 조금 띄워 그립니다(지우지 않음). */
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
  /* 표를 스크롤해도 머리줄이 위에 붙어 있게 합니다. */
  position: sticky;
  top: 0;
  background: var(--color-surface-raised);
  color: var(--color-text-muted);
}
</style>
