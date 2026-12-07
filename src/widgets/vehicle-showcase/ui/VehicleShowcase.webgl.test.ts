import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import VehicleShowcase from './VehicleShowcase.vue'

// 화면 가까이 오는 순간을 직접 부르고, WebGL은 쓸 수 없는 기기로 둡니다.
const near = vi.hoisted(() => {
  const state: { callback: (() => void) | null } = { callback: null }
  return state
})
const webgl = vi.hoisted(() => ({ check: vi.fn(() => false) }))
vi.mock('@shared/lib/canvas/webgl', () => ({ isWebGLAvailable: webgl.check }))
vi.mock('@shared/lib/scheduling', async (original) => ({
  ...(await original<typeof import('@shared/lib/scheduling')>()),
  whenNearViewport: (_element: Element, callback: () => void) => {
    near.callback = callback
    return () => {}
  },
}))

describe('VehicleShowcase의 WebGL 확인', () => {
  it('화면 가까이 오기 전에는 WebGL을 확인하지 않고(첫 로딩에서 context를 만들지 않음), 다가오면 확인해 쓸 수 없으면 안내합니다', async () => {
    const wrapper = mount(VehicleShowcase, {
      props: { vehicle: { modelId: 'genesis-g80', paint: { name: 'Vik Black', hex: '#0e0f11' }, speed: 40, metrics: [], maker: 'Genesis' } },
    })
    await flushPromises()
    expect(webgl.check).not.toHaveBeenCalled()
    expect(wrapper.find('canvas').exists()).toBe(true)

    near.callback?.()
    await flushPromises()
    expect(webgl.check).toHaveBeenCalledTimes(1)
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.text()).toContain('WebGL')
  })
})
