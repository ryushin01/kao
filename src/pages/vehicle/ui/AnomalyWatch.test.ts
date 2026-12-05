import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { MetricReading } from '@shared/api'
import { metricFixture } from '@shared/testing'
import type { Detector } from '../lib/anomaly-detector'
import { WINDOW } from '../lib/anomaly-window'
import AnomalyWatch from './AnomalyWatch.vue'

// 화면 가까이 오면 바로 모델을 받는 것으로 둡니다(IntersectionObserver 대신).
vi.mock('@shared/lib', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/lib')>()),
  whenNearViewport: (_el: Element, callback: () => void) => {
    callback()
    return () => {}
  },
}))

const coolant = (value: number): MetricReading => ({ ...metricFixture, value, state: 'nominal' })
const detector = (probability: number): Detector => ({
  meta: { window: WINDOW, lookaheadSeconds: 30, threshold: 0.6 },
  predict: (w) => w.map(() => probability),
})

async function feed(wrapper: ReturnType<typeof mount>, count: number) {
  for (let i = 0; i < count; i += 1) await wrapper.setProps({ metrics: [coolant(90 + i * 0.1)] })
  await flushPromises()
}

describe('AnomalyWatch', () => {
  it('흐름이 16초 모이기 전에는 모으는 중이라고 알립니다', async () => {
    const wrapper = mount(AnomalyWatch, { props: { metrics: [coolant(90)], load: async () => detector(0.1) } })
    await flushPromises()
    expect(wrapper.text()).toContain('흐름을 모으는 중입니다')
  })

  it('곧 경고선을 넘을 흐름이면 지표 옆에 표시하고 화면 낭독기에 한 번 알립니다', async () => {
    const wrapper = mount(AnomalyWatch, { props: { metrics: [coolant(90)], load: async () => detector(0.9) } })
    await feed(wrapper, WINDOW + 4)
    const item = wrapper.get('li')
    expect(item.text()).toContain('냉각수 온도')
    expect(item.text()).toContain('90%')
    expect(item.text()).toContain('곧 경고선 도달 예상')
    expect(wrapper.get('[role="status"]').text()).toBe('냉각수 온도: 30초 안에 경고선을 넘을 흐름입니다.')
  })

  it('평소 흐름이면 그렇다고 보여 줍니다', async () => {
    const wrapper = mount(AnomalyWatch, { props: { metrics: [coolant(90)], load: async () => detector(0.2) } })
    await feed(wrapper, WINDOW + 4)
    expect(wrapper.get('li').text()).toContain('평소 흐름')
    expect(wrapper.get('[role="status"]').text()).toBe('')
  })

  it('모델을 받지 못하면 예측만 쉰다고 알립니다', async () => {
    const wrapper = mount(AnomalyWatch, { props: { metrics: [coolant(90)], load: async () => Promise.reject(new Error('offline')) } })
    await flushPromises()
    expect(wrapper.text()).toContain('모델을 불러오지 못해 예측을 쉽니다')
  })
})
