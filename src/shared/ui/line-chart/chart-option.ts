// [파일 설명] ECharts 설정 객체(option)를 만드는 순수 함수 모음입니다. 입력이 같으면 늘 같은 설정을 돌려주므로 단위 테스트가 쉽습니다.
// 이 파일은 옵션 모양만 만듭니다(타입만 가져옴). ECharts 본체는 그래프를 그릴 때 따로 받습니다(LineChartCanvas.vue).
// import type은 빌드 결과에서 사라지므로 이 파일을 가져와도 ECharts 코드가 첫 화면에 붙지 않습니다.
import type { LineSeriesOption } from 'echarts/charts'
import type {
  AriaComponentOption,
  DataZoomComponentOption,
  GridComponentOption,
  MarkLineComponentOption,
  TooltipComponentOption,
  VisualMapComponentOption,
} from 'echarts/components'
import type { ComposeOption } from 'echarts/core'
import type { TooltipComponentFormatterCallbackParams } from 'echarts'
import { formatClock, formatNumber } from '../../lib'

/** 기준선 하나(값, 라벨, 경고·위험 구분) */
export interface ChartThreshold {
  value: number
  label: string
  tone: 'warning' | 'critical'
}

/** 그래프의 점 하나(시각 ms, 값) */
export interface ChartSample {
  at: number
  value: number
}

/** high: 기준값보다 높으면 문제, low: 낮으면 문제 */
export type ChartDirection = 'high' | 'low'
export type ChartStatus = 'nominal' | 'warning' | 'critical'

// 상태의 한국어 이름(툴팁·표에 씀)
export const STATUS_LABEL: Record<ChartStatus, string> = { nominal: '정상', warning: '경고', critical: '위험' }

/** KAO 토큰(src/app/styles/tokens.css)에서 읽은 색·글꼴. SVG 속성에는 CSS 변수를 쓸 수 없어 값으로 넘깁니다. */
export interface ChartTheme {
  text: string
  muted: string
  line: string
  lineStrong: string
  surface: string
  warning: string
  critical: string
  accent: string
  fontMono: string
}

// CSS 변수를 읽지 못할 때(테스트, 마운트 전) 쓰는 대체 색. tokens.css와 같은 값입니다.
export const FALLBACK_THEME: ChartTheme = {
  text: '#f2efea',
  muted: '#a9a29c',
  line: 'rgba(255,255,255,0.14)',
  lineStrong: 'rgba(255,255,255,0.3)',
  surface: '#070505',
  warning: '#f5b544',
  critical: '#ff5c4d',
  accent: '#8b0000',
  fontMono: 'ui-monospace, Menlo, Consolas, monospace',
}

// ComposeOption: 등록한 차트·컴포넌트의 옵션만 허용하는 ECharts 타입. 등록하지 않은 기능을 쓰면 타입 오류가 납니다.
export type LineChartOption = ComposeOption<
  | LineSeriesOption
  | GridComponentOption
  | TooltipComponentOption
  | MarkLineComponentOption
  | DataZoomComponentOption
  | VisualMapComponentOption
  | AriaComponentOption
>

/** buildChartOption에 넘기는 값 */
export interface ChartOptionInput {
  samples: ChartSample[]
  label: string
  unit: string
  precision: number
  thresholds: ChartThreshold[]
  direction: ChartDirection
  /** 화면 낭독기용 요약 문장(ECharts aria 설명) */
  summary: string
  theme: ChartTheme
  // false면(동작 줄이기) 애니메이션을 끕니다.
  animate: boolean
}

/** 값의 상태. 위험 기준을 먼저 봅니다(위험 값은 경고 기준도 넘었기 때문). */
export function statusOf(value: number, thresholds: ChartThreshold[], direction: ChartDirection): ChartStatus {
  // 방향에 따라 '넘었다'의 뜻이 다릅니다: high는 이상, low는 이하
  const crossed = (limit: number) => (direction === 'high' ? value >= limit : value <= limit)
  const critical = thresholds.find((item) => item.tone === 'critical')
  const warning = thresholds.find((item) => item.tone === 'warning')
  if (critical && crossed(critical.value)) return 'critical'
  if (warning && crossed(warning.value)) return 'warning'
  return 'nominal'
}

/** 그래프 세로 범위. 기준선이 늘 보이도록 기준값까지 넣고 위아래로 12% 여유를 둡니다. */
export function chartDomain(samples: ChartSample[], thresholds: ChartThreshold[]) {
  const values = samples.map((sample) => sample.value)
  // 점이 없으면 0~1로 그립니다.
  const all = values.length ? [...values, ...thresholds.map((item) => item.value)] : [0, 1]
  let min = Math.min(...all)
  let max = Math.max(...all)
  // 모든 값이 같으면 범위가 0이 되어 선이 축에 붙으므로 ±1을 벌립니다.
  if (min === max) {
    min -= 1
    max += 1
  }
  const room = (max - min) * 0.12
  return { min: min - room, max: max + room }
}

/**
 * 선 색을 상태에 맞게 바꾸는 visualMap 조각. 기준선과 같은 경계에서 정상(글자색)·경고·위험 색으로 나뉩니다.
 * 색만으로 구분하지 않도록 기준선 라벨·툴팁·표에 상태 글자를 함께 씁니다.
 * gte·lt는 '이상·미만' 경계입니다(gt·lte는 '초과·이하').
 */
export function statusPieces(thresholds: ChartThreshold[], direction: ChartDirection, theme: ChartTheme) {
  const warning = thresholds.find((item) => item.tone === 'warning')?.value
  const critical = thresholds.find((item) => item.tone === 'critical')?.value
  const pieces: Array<{ gte?: number; lt?: number; lte?: number; gt?: number; color: string }> = []
  // 높으면 문제: 첫 기준 미만은 정상, 경고 이상 위험 미만은 경고, 위험 이상은 위험
  if (direction === 'high') {
    const firstLimit = warning ?? critical
    // 기준선이 없으면 색을 나누지 않습니다.
    if (firstLimit === undefined) return []
    pieces.push({ lt: firstLimit, color: theme.text })
    if (warning !== undefined)
      pieces.push(critical === undefined ? { gte: warning, color: theme.warning } : { gte: warning, lt: critical, color: theme.warning })
    if (critical !== undefined) pieces.push({ gte: critical, color: theme.critical })
    // 낮으면 문제: 방향만 뒤집어 같은 규칙
  } else {
    const firstLimit = warning ?? critical
    if (firstLimit === undefined) return []
    pieces.push({ gt: firstLimit, color: theme.text })
    if (warning !== undefined)
      pieces.push(critical === undefined ? { lte: warning, color: theme.warning } : { lte: warning, gt: critical, color: theme.warning })
    if (critical !== undefined) pieces.push({ lte: critical, color: theme.critical })
  }
  return pieces
}

/** 그래프 하나의 ECharts 설정을 만듭니다. */
export function buildChartOption(input: ChartOptionInput): LineChartOption {
  const { samples, unit, precision, thresholds, direction, theme } = input
  const format = (value: number) => `${formatNumber(value, precision)}${unit}`
  const domain = chartDomain(samples, thresholds)
  const pieces = statusPieces(thresholds, direction, theme)
  // 축 글자 공통 모양
  const axisText = { color: theme.muted, fontFamily: theme.fontMono, fontSize: 11 }

  // 툴팁 내용(HTML). 포인터나 키보드로 고른 시각의 값·상태를 보여 줍니다.
  const tooltipFormatter = (params: TooltipComponentFormatterCallbackParams) => {
    // trigger: 'axis'면 계열 목록(배열)이 오므로 첫 계열만 봅니다.
    const first = Array.isArray(params) ? params[0] : params
    const sample = first ? samples[first.dataIndex] : undefined
    if (!sample) return ''
    const status = STATUS_LABEL[statusOf(sample.value, thresholds, direction)]
    return `<strong style="font-family:${theme.fontMono};font-size:16px;color:${theme.text}">${format(sample.value)}</strong><br>${formatClock(sample.at)} · ${status}`
  }

  return {
    // 동작 줄이기 중이면 애니메이션을 끕니다.
    animation: input.animate,
    animationDurationUpdate: input.animate ? 300 : 0,
    textStyle: { fontFamily: theme.fontMono, color: theme.muted },
    // aria: ECharts가 그래프 요소에 요약 문장을 aria-label로 붙입니다.
    aria: { enabled: true, label: { enabled: true, description: input.summary } },
    // 오른쪽 92px은 선 끝 라벨과 기준선 라벨 자리
    grid: { top: 16, right: 92, bottom: 64, left: 52 },
    // 가로축: 시간. 눈금 글자는 HH:MM, 겹치면 숨깁니다.
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: theme.lineStrong } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { ...axisText, hideOverlap: true, formatter: (value: number) => formatClock(value).slice(0, 5) },
    },
    // 세로축: 값. 범위는 chartDomain이 정합니다.
    yAxis: {
      type: 'value',
      min: domain.min,
      max: domain.max,
      splitNumber: 4,
      // 범위 끝(여유를 둔 값)은 눈금 숫자로 적지 않습니다.
      axisLabel: { ...axisText, showMinLabel: false, showMaxLabel: false, formatter: (value: number) => formatNumber(value, precision) },
      splitLine: { lineStyle: { color: theme.line, width: 1 } },
    },
    tooltip: {
      trigger: 'axis',
      renderMode: 'html',
      backgroundColor: 'rgba(0,0,0,0.88)',
      borderColor: theme.lineStrong,
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: theme.muted, fontSize: 12, fontFamily: theme.fontMono },
      axisPointer: { type: 'line', lineStyle: { color: theme.muted, width: 1 } },
      formatter: tooltipFormatter,
    },
    // 시간 축 확대: 아래 막대를 끌거나, Ctrl(⌘)+휠·두 손가락으로 확대합니다. 그냥 휠·끌기는 화면 스크롤에 둡니다.
    // filterMode 'none'은 확대해도 범위 밖 점을 지우지 않아 선이 끊기지 않게 합니다.
    dataZoom: [
      { type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: 'ctrl', moveOnMouseWheel: false, moveOnMouseMove: false },
      {
        type: 'slider',
        xAxisIndex: 0,
        filterMode: 'none',
        height: 22,
        bottom: 8,
        borderColor: theme.lineStrong,
        backgroundColor: 'transparent',
        fillerColor: 'rgba(139,0,0,0.35)',
        dataBackground: { lineStyle: { color: theme.muted, width: 1 }, areaStyle: { color: 'transparent' } },
        selectedDataBackground: { lineStyle: { color: theme.text, width: 1 }, areaStyle: { color: 'transparent' } },
        handleStyle: { color: theme.text, borderColor: theme.surface },
        moveHandleStyle: { color: theme.lineStrong },
        textStyle: axisText,
        labelFormatter: (value: number) => formatClock(value).slice(0, 5),
      },
    ],
    // 기준선이 있을 때만 visualMap(상태 색)을 넣습니다. ...(조건 ? {…} : {})는 조건부로 속성을 더하는 관용구입니다.
    ...(pieces.length ? { visualMap: { show: false, type: 'piecewise', seriesIndex: 0, dimension: 1, pieces } } : {}),
    series: [
      {
        type: 'line',
        name: input.label,
        // ECharts 시간 축 데이터 모양: [시각, 값]
        data: samples.map((sample) => [sample.at, sample.value]),
        // 평소에는 점을 숨기고 선만 그립니다(툴팁으로 고른 점만 보임).
        showSymbol: false,
        symbolSize: 8,
        // 선 색을 직접 정하면 visualMap(상태 색)보다 앞서므로, 기준선이 없을 때만 계열 색으로 줍니다.
        ...(pieces.length ? {} : { color: theme.text }),
        lineStyle: { width: 2, cap: 'round', join: 'round' },
        itemStyle: { borderColor: theme.surface, borderWidth: 2 },
        emphasis: { disabled: true },
        // 마지막 값은 선 끝에 직접 적습니다(범례 없이 바로 읽게).
        endLabel: {
          show: samples.length > 0,
          color: theme.text,
          fontFamily: theme.fontMono,
          fontSize: 12,
          fontWeight: 600,
          formatter: () => {
            const last = samples.at(-1)
            return last ? format(last.value) : ''
          },
        },
      },
      // 기준선은 데이터가 없는 둘째 계열에 둡니다. 선 계열에 두면 visualMap이 기준선 색까지 상태 색으로 덮습니다.
      {
        type: 'line',
        name: '기준선',
        data: [],
        silent: true,
        tooltip: { show: false },
        markLine: {
          silent: true,
          symbol: 'none',
          animation: false,
          // 경고는 점선, 위험은 실선으로 모양도 다르게 그리고 글자 라벨을 붙입니다.
          data: thresholds.map((item) => ({
            yAxis: item.value,
            name: item.label,
            lineStyle: { color: item.tone === 'critical' ? theme.critical : theme.warning, width: 1.5, type: item.tone === 'critical' ? 'solid' : 'dashed' },
            label: { show: true, position: 'end', formatter: item.label, color: theme.muted, fontFamily: theme.fontMono, fontSize: 11 },
          })),
        },
      },
    ],
  }
}
