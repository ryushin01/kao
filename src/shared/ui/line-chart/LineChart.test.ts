import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { ChartThreshold, LineChartOption } from './chart-option'
import LineChart from './LineChart.vue'

// ECharts는 브라우저 E2E에서 그립니다. 여기서는 그래프 조각이 받은 옵션·고른 점만 봅니다.
interface Received {
  option: LineChartOption | null
  activeIndex: number | null
}
const received: Received = vi.hoisted(() => ({ option: null, activeIndex: null }))
vi.mock('./LineChartCanvas.vue', () => ({
  __esModule: true,
  default: defineComponent<{ option: LineChartOption; activeIndex: number | null }>(
    (props) => () => {
      received.option = props.option
      received.activeIndex = props.activeIndex
      return h('div', { class: 'fake-echarts' })
    },
    { props: ['option', 'activeIndex'] },
  ),
}))

const start = Date.UTC(2026, 10, 12, 3, 0, 0)
const samples = Array.from({ length: 5 }, (_, i) => ({ at: start + i * 60_000, value: 100 + i * 2 }))
const thresholds: ChartThreshold[] = [{ value: 105, label: '경고 105', tone: 'warning' }]

const lineData = () => {
  const option = received.option
  const series = option && Array.isArray(option.series) ? option.series[0] : undefined
  return series?.data
}

describe('LineChart', () => {
  it('요약 문장과, 같은 값을 상태 글자와 함께 표로 보여 줍니다', () => {
    const wrapper = mount(LineChart, { props: { samples, label: '냉각수 온도 이력', unit: '°C', thresholds } })
    expect(wrapper.get('figcaption').text()).toContain('최저 100°C, 최고 108°C, 마지막 108°C')
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(5)
    expect(rows[0]!.text()).toContain('정상')
    expect(rows[4]!.text()).toContain('경고')
    expect(wrapper.get('table caption').text()).toBe('냉각수 온도 이력 기록 표')
  })

  it('마운트한 뒤 ECharts 그래프 조각에 데이터를 넘기고, 데이터가 바뀌면 다시 넘깁니다', async () => {
    const wrapper = mount(LineChart, { props: { samples, label: '냉각수', unit: '°C' } })
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.find('.fake-echarts').exists()).toBe(true))
    expect(lineData()).toEqual(samples.map((sample) => [sample.at, sample.value]))

    const next = [...samples, { at: start + 5 * 60_000, value: 120 }]
    await wrapper.setProps({ samples: next })
    expect(lineData()).toHaveLength(6)
    expect(wrapper.findAll('tbody tr')).toHaveLength(6)
  })

  it('화살표 키로 시각을 옮기면 그 점의 툴팁을 열고 읽기 문구가 따라갑니다', async () => {
    const wrapper = mount(LineChart, { props: { samples, label: '냉각수', unit: '°C', thresholds } })
    await vi.waitFor(() => expect(wrapper.find('.fake-echarts').exists()).toBe(true))
    const plot = wrapper.get('[role="slider"]')
    await plot.trigger('keydown', { key: 'End' })
    expect(received.activeIndex).toBe(4)
    expect(wrapper.get('[aria-live="polite"]').text()).toContain('108°C 경고')
    await plot.trigger('keydown', { key: 'ArrowLeft' })
    expect(received.activeIndex).toBe(3)
    expect(wrapper.get('[aria-live="polite"]').text()).toContain('106°C 경고')
    await plot.trigger('keydown', { key: 'Escape' })
    expect(received.activeIndex).toBeNull()
  })
})
