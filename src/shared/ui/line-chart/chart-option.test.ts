import { describe, expect, it } from 'vitest'
import { buildChartOption, chartDomain, FALLBACK_THEME, statusOf, statusPieces } from './chart-option'
import type { ChartOptionInput, ChartThreshold } from './chart-option'

const start = Date.UTC(2026, 10, 12, 3, 0, 0)
const samples = Array.from({ length: 5 }, (_, i) => ({ at: start + i * 60_000, value: 100 + i * 4 }))
const thresholds: ChartThreshold[] = [
  { value: 105, label: '경고 105', tone: 'warning' },
  { value: 115, label: '위험 115', tone: 'critical' },
]
const input = (overrides: Partial<ChartOptionInput> = {}): ChartOptionInput => ({
  samples,
  label: '냉각수 온도 이력',
  unit: '°C',
  precision: 0,
  thresholds,
  direction: 'high',
  summary: '냉각수 온도 이력 그래프. 요약',
  theme: FALLBACK_THEME,
  animate: true,
  ...overrides,
})

const seriesOf = (option: ReturnType<typeof buildChartOption>, index = 0) => {
  const series = option.series
  const found = Array.isArray(series) ? series[index] : series
  if (!found || found.type !== 'line') throw new Error('선 계열이 없습니다.')
  return found
}

describe('buildChartOption', () => {
  it('받은 점을 [시각, 값]으로 시간 축 선에 넣습니다', () => {
    const series = seriesOf(buildChartOption(input()))
    expect(series.data).toEqual(samples.map((sample) => [sample.at, sample.value]))
  })

  it('경고·위험 기준선을 글자 라벨과 다른 선 모양으로, 상태 색(visualMap)이 덮지 않는 계열에 그립니다(markLine)', () => {
    const option = buildChartOption(input())
    expect(option.visualMap).toMatchObject({ seriesIndex: 0 })
    const data = seriesOf(option, 1).markLine?.data
    expect(data).toEqual([
      expect.objectContaining({
        yAxis: 105,
        label: expect.objectContaining({ formatter: '경고 105' }),
        lineStyle: expect.objectContaining({ type: 'dashed', color: FALLBACK_THEME.warning }),
      }),
      expect.objectContaining({
        yAxis: 115,
        label: expect.objectContaining({ formatter: '위험 115' }),
        lineStyle: expect.objectContaining({ type: 'solid', color: FALLBACK_THEME.critical }),
      }),
    ])
  })

  it('ECharts aria에 요약 문장을 넣고, 시간 축 확대(dataZoom)를 둡니다', () => {
    const option = buildChartOption(input())
    expect(option.aria).toMatchObject({ enabled: true, label: { description: '냉각수 온도 이력 그래프. 요약' } })
    expect(option.dataZoom).toEqual([expect.objectContaining({ type: 'inside' }), expect.objectContaining({ type: 'slider' })])
  })

  it('기준선이 없으면 상태 색(visualMap)을 쓰지 않고, 동작 줄이기면 애니메이션을 끕니다', () => {
    const option = buildChartOption(input({ thresholds: [], animate: false }))
    expect(option.visualMap).toBeUndefined()
    expect(option.animation).toBe(false)
  })
})

describe('상태 구간', () => {
  it('높을수록 문제인 지표는 기준값 이상에서 경고·위험입니다', () => {
    expect(statusOf(100, thresholds, 'high')).toBe('nominal')
    expect(statusOf(105, thresholds, 'high')).toBe('warning')
    expect(statusOf(120, thresholds, 'high')).toBe('critical')
    expect(statusPieces(thresholds, 'high', FALLBACK_THEME)).toEqual([
      { lt: 105, color: FALLBACK_THEME.text },
      { gte: 105, lt: 115, color: FALLBACK_THEME.warning },
      { gte: 115, color: FALLBACK_THEME.critical },
    ])
  })

  it('낮을수록 문제인 지표는 기준값 이하에서 경고·위험입니다', () => {
    const low: ChartThreshold[] = [
      { value: 40, label: '경고 40', tone: 'warning' },
      { value: 25, label: '위험 25', tone: 'critical' },
    ]
    expect(statusOf(50, low, 'low')).toBe('nominal')
    expect(statusOf(30, low, 'low')).toBe('warning')
    expect(statusOf(20, low, 'low')).toBe('critical')
    expect(statusPieces(low, 'low', FALLBACK_THEME)).toEqual([
      { gt: 40, color: FALLBACK_THEME.text },
      { lte: 40, gt: 25, color: FALLBACK_THEME.warning },
      { lte: 25, color: FALLBACK_THEME.critical },
    ])
  })

  it('세로 범위에 기준선까지 넣어 늘 보이게 합니다', () => {
    const domain = chartDomain([{ at: start, value: 100 }], thresholds)
    expect(domain.min).toBeLessThan(100)
    expect(domain.max).toBeGreaterThan(115)
  })
})
