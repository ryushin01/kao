import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nuxtTest } from '@shared/testing/index.nuxt'
import RouteLoader from './RouteLoader.vue'

beforeEach(() => {
  nuxtTest.reset()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

const status = (wrapper: ReturnType<typeof mount>) => wrapper.get('[role="status"]').text()

describe('RouteLoader', () => {
  it('300ms 안에 끝난 이동은 띄우지 않고, 오래 걸리면 "화면을 불러오는 중"을 알립니다', async () => {
    const wrapper = mount(RouteLoader)
    nuxtTest.callHook('page:loading:start')
    nuxtTest.callHook('page:loading:end')
    await vi.advanceTimersByTimeAsync(1000)
    expect(status(wrapper)).toBe('')

    nuxtTest.callHook('page:loading:start')
    await vi.advanceTimersByTimeAsync(400)
    expect(status(wrapper)).toBe('화면을 불러오는 중')
  })

  it('이동 중 오류가 나도 로딩 화면이 남지 않습니다', async () => {
    const wrapper = mount(RouteLoader)
    nuxtTest.callHook('page:loading:start')
    await vi.advanceTimersByTimeAsync(400)
    nuxtTest.callHook('app:error')
    await vi.advanceTimersByTimeAsync(1000)
    expect(status(wrapper)).toBe('')
  })

  it('사라지면 건 훅을 모두 풉니다', () => {
    const wrapper = mount(RouteLoader)
    wrapper.unmount()
    expect([...nuxtTest.hooks.values()].every((set) => set.size === 0)).toBe(true)
  })
})
