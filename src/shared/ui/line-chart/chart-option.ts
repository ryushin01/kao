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

// 이 파일은 옵션 모양만 만듭니다(타입만 가져옴). ECharts 본체는 그래프를 그릴 때 따로 받습니다(LineChartCanvas.vue).

export interface ChartThreshold {
  value: number
  label: string
  tone: 'warning' | 'critical'
}

export interface ChartSample {
  at: number
  value: number
}

/** high: 기준값보다 높으면 문제, low: 낮으면 문제 */
export type ChartDirection = 'high' | 'low'
export type ChartStatus = 'nominal' | 'warning' | 'critical'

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

export type LineChartOption = ComposeOption<
  | LineSeriesOption
  | GridComponentOption
  | TooltipComponentOption
  | MarkLineComponentOption
  | DataZoomComponentOption
  | VisualMapComponentOption
  | AriaComponentOption
>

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
  animate: boolean
}

/** 값의 상태. 위험 기준을 먼저 봅니다. */
export function statusOf(value: number, thresholds: ChartThreshold[], direction: ChartDirection): ChartStatus {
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
  const all = values.length ? [...values, ...thresholds.map((item) => item.value)] : [0, 1]
  let min = Math.min(...all)
  let max = Math.max(...all)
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
 */
export function statusPieces(thresholds: ChartThreshold[], direction: ChartDirection, theme: ChartTheme) {
  const warning = thresholds.find((item) => item.tone === 'warning')?.value
  const critical = thresholds.find((item) => item.tone === 'critical')?.value
  const pieces: Array<{ gte?: number; lt?: number; lte?: number; gt?: number; color: string }> = []
  if (direction === 'high') {
    const firstLimit = warning ?? critical
    if (firstLimit === undefined) return []
    pieces.push({ lt: firstLimit, color: theme.text })
    if (warning !== undefined)
      pieces.push(critical === undefined ? { gte: warning, color: theme.warning } : { gte: warning, lt: critical, color: theme.warning })
    if (critical !== undefined) pieces.push({ gte: critical, color: theme.critical })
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

export function buildChartOption(input: ChartOptionInput): LineChartOption {
  const { samples, unit, precision, thresholds, direction, theme } = input
  const format = (value: number) => `${formatNumber(value, precision)}${unit}`
  const domain = chartDomain(samples, thresholds)
  const pieces = statusPieces(thresholds, direction, theme)
  const axisText = { color: theme.muted, fontFamily: theme.fontMono, fontSize: 11 }

  const tooltipFormatter = (params: TooltipComponentFormatterCallbackParams) => {
    const first = Array.isArray(params) ? params[0] : params
    const sample = first ? samples[first.dataIndex] : undefined
    if (!sample) return ''
    const status = STATUS_LABEL[statusOf(sample.value, thresholds, direction)]
    return `<strong style="font-family:${theme.fontMono};font-size:16px;color:${theme.text}">${format(sample.value)}</strong><br>${formatClock(sample.at)} · ${status}`
  }

  return {
    animation: input.animate,
    animationDurationUpdate: input.animate ? 300 : 0,
    textStyle: { fontFamily: theme.fontMono, color: theme.muted },
    aria: { enabled: true, label: { enabled: true, description: input.summary } },
    grid: { top: 16, right: 92, bottom: 64, left: 52 },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: theme.lineStrong } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { ...axisText, hideOverlap: true, formatter: (value: number) => formatClock(value).slice(0, 5) },
    },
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
    ...(pieces.length ? { visualMap: { show: false, type: 'piecewise', seriesIndex: 0, dimension: 1, pieces } } : {}),
    series: [
      {
        type: 'line',
        name: input.label,
        data: samples.map((sample) => [sample.at, sample.value]),
        showSymbol: false,
        symbolSize: 8,
        // 선 색을 직접 정하면 visualMap(상태 색)보다 앞서므로, 기준선이 없을 때만 계열 색으로 줍니다.
        ...(pieces.length ? {} : { color: theme.text }),
        lineStyle: { width: 2, cap: 'round', join: 'round' },
        itemStyle: { borderColor: theme.surface, borderWidth: 2 },
        emphasis: { disabled: true },
        // 마지막 값은 선 끝에 직접 적습니다.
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
