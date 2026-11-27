import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EventHorizon from './EventHorizon.vue'

/**
 * 블랙홀 배경은 WebGL context를 만드는 데(GPU 없는 기기에서는 CPU로 초기화, 수백 ms~초) 첫 화면의 주 스레드를 막지 않도록,
 * 화면을 쓰기 시작하거나 15초 뒤 한가할 때 셰이더를 시작합니다. 그 전에는 CSS로 그린 배경을 보여 줍니다.
 */
describe('EventHorizon', () => {
  const getContext = vi.fn(() => null)

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
      callback()
      return 1
    })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(getContext)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    getContext.mockClear()
  })

  it('첫 화면에서는 WebGL context를 만들지 않고 CSS 배경을 보이다가, 화면을 쓰기 시작하면 셰이더를 시작합니다', async () => {
    const wrapper = mount(EventHorizon, { attachTo: document.body })
    await vi.advanceTimersByTimeAsync(1000)
    expect(getContext).not.toHaveBeenCalled()
    expect(wrapper.find('.event-horizon__fallback').exists()).toBe(true)
    expect(wrapper.attributes('aria-hidden')).toBe('true')

    window.dispatchEvent(new Event('pointermove'))
    await vi.advanceTimersByTimeAsync(0)
    expect(getContext).toHaveBeenCalled()
    // 이 환경에는 WebGL이 없어(context가 null) CSS 배경을 그대로 둡니다.
    expect(wrapper.find('canvas').exists()).toBe(false)
    expect(wrapper.find('.event-horizon__fallback').exists()).toBe(true)
    wrapper.unmount()
  })

  it('아무것도 하지 않아도 15초 뒤에는 시작합니다', async () => {
    const wrapper = mount(EventHorizon, { attachTo: document.body })
    await vi.advanceTimersByTimeAsync(14_000)
    expect(getContext).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(getContext).toHaveBeenCalled()
    wrapper.unmount()
  })
})
