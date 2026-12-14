import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HistoryResponse } from '@shared/api'
import { metricFixture } from '@shared/testing'
import MetricHistory from './MetricHistory.vue'

const fetchHistory = vi.hoisted(() => vi.fn<(vehicleId: string, metric: string, minutes: number, signal?: AbortSignal) => Promise<HistoryResponse>>())
vi.mock('@shared/api', async (original) => ({ ...(await original<typeof import('@shared/api')>()), fetchHistory }))

const to = Date.UTC(2026, 10, 14, 4, 30, 0)
const history = (liveSamples: number, points = 4): HistoryResponse => ({
  vehicleId: 'kao-0001',
  metric: metricFixture,
  from: to - 600_000,
  to,
  samples: Array.from({ length: points }, (_, i) => ({ at: to - (points - 1 - i) * 1000, value: 100 + i })),
  liveSamples,
})

afterEach(() => fetchHistory.mockReset())

describe('MetricHistory', () => {
  it('실차 측정값으로 채운 점이 있으면 몇 점인지 알려 줍니다', async () => {
    fetchHistory.mockResolvedValue(history(3))
    const wrapper = mount(MetricHistory, { props: { vehicleId: 'kao-0001', metrics: [metricFixture] } })
    await flushPromises()
    expect(fetchHistory).toHaveBeenCalledWith('kao-0001', 'coolant', 10, expect.any(AbortSignal))
    expect(wrapper.text()).toContain('그래프 4점 가운데 3점이 실차 측정값이고, 나머지는 시뮬레이션입니다.')
    wrapper.unmount()
  })

  it('모두 실측이면 그렇게, 모두 시뮬레이션이면 따로 알리지 않습니다', async () => {
    fetchHistory.mockResolvedValue(history(4))
    const live = mount(MetricHistory, { props: { vehicleId: 'kao-0001', metrics: [metricFixture] } })
    await flushPromises()
    expect(live.text()).toContain('그래프의 모든 점이 실차 측정값입니다.')
    live.unmount()

    fetchHistory.mockResolvedValue(history(0))
    const simulated = mount(MetricHistory, { props: { vehicleId: 'kao-0001', metrics: [metricFixture] } })
    await flushPromises()
    expect(simulated.text()).not.toContain('실차 측정값')
    simulated.unmount()
  })

  it('실차 신호인데 이 지표의 실측값이 없으면 시뮬레이션 기준이라고 밝힙니다', async () => {
    fetchHistory.mockResolvedValue(history(0))
    const wrapper = mount(MetricHistory, { props: { vehicleId: 'kao-0001', metrics: [metricFixture], live: true } })
    await flushPromises()
    expect(wrapper.text()).toContain('이 구간에는 이 지표의 실차 측정값이 없어 그래프는 시뮬레이션 기준입니다.')
    wrapper.unmount()
  })

  it('오류 알림 영역은 처음부터 두고, 받지 못하면 그 안에 문구만 넣습니다', async () => {
    fetchHistory.mockResolvedValue(history(0))
    const wrapper = mount(MetricHistory, { props: { vehicleId: 'kao-0001', metrics: [metricFixture] } })
    await flushPromises()
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toBe('')
    fetchHistory.mockRejectedValue(new Error('기록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'))
    await wrapper.get('input[type="radio"][value="30"]').setValue(true)
    await flushPromises()
    // 같은 요소(처음부터 있던 영역)에 문구가 들어갑니다.
    expect(wrapper.get('[role="alert"]').element).toBe(alert.element)
    expect(alert.text()).toContain('기록을 불러오지 못했습니다')
    wrapper.unmount()
  })

  it('지표 셀렉트는 레이블과 연결하고, 직접 그린 화살표는 보조기기에서 숨깁니다', async () => {
    fetchHistory.mockResolvedValue(history(0))
    const wrapper = mount(MetricHistory, { props: { vehicleId: 'kao-0001', metrics: [metricFixture] } })
    await flushPromises()
    const select = wrapper.get('select')
    expect(wrapper.get(`label[for="${select.attributes('id')}"]`).text()).toBe('지표')
    expect(wrapper.get('.history__select svg').attributes('aria-hidden')).toBe('true')
    wrapper.unmount()
  })

  it('CSV로 내려받기는 지금 보이는 기록을 탈것·지표·기간이 든 이름의 파일로 만듭니다', async () => {
    fetchHistory.mockResolvedValue(history(0, 2))
    // 내려받기는 blob 주소를 가진 <a download>를 눌러 일어납니다. 만든 Blob과 누른 링크를 붙잡아 봅니다.
    let blob: Blob | undefined
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((source) => {
      if (source instanceof Blob) blob = source
      return 'blob:kao-test'
    })
    let filename = ''
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      filename = this.download
    })
    const wrapper = mount(MetricHistory, { props: { vehicleId: 'kao-0001', metrics: [metricFixture] } })
    const button = wrapper.findAll('button').find((item) => item.text() === 'CSV로 내려받기')
    // 기록을 받기 전에는 잠겨 있습니다.
    expect(button?.attributes('disabled')).toBeDefined()
    await flushPromises()
    await button?.trigger('click')

    expect(filename).toBe('kao-kao-0001-coolant-10min.csv')
    const text = await blob?.text()
    expect(text).toContain(`시각(UTC),${metricFixture.label}(${metricFixture.unit})`)
    expect(text).toContain(`${new Date(to - 1000).toISOString()},100`)
    expect(text).toContain(`${new Date(to).toISOString()},101`)
    createObjectURL.mockRestore()
    click.mockRestore()
    wrapper.unmount()
  })
})
