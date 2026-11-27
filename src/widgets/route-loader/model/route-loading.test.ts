import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRouteLoading, FINISH_MS, SHOW_DELAY_MS } from './route-loading'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createRouteLoading', () => {
  it('300ms 안에 끝난 이동은 로딩 화면을 띄우지 않습니다', () => {
    const loading = createRouteLoading()
    loading.start()
    vi.advanceTimersByTime(SHOW_DELAY_MS - 50)
    loading.finish()
    vi.advanceTimersByTime(1000)
    expect(loading.phase.value).toBe('idle')
  })

  it('300ms가 지나면 보이고, 진행률이 차오르다 끝나면 1이 되어 마무리 동작 뒤 사라집니다', () => {
    const loading = createRouteLoading({ now: () => Date.now() })
    loading.start()
    expect(loading.phase.value).toBe('waiting')
    vi.advanceTimersByTime(SHOW_DELAY_MS)
    expect(loading.phase.value).toBe('loading')
    expect(loading.progress.value).toBe(0)

    vi.advanceTimersByTime(1000)
    const early = loading.progress.value
    vi.advanceTimersByTime(3000)
    expect(early).toBeGreaterThan(0)
    expect(loading.progress.value).toBeGreaterThan(early)
    expect(loading.progress.value).toBeLessThan(0.9)

    loading.finish()
    expect(loading.phase.value).toBe('finishing')
    expect(loading.progress.value).toBe(1)
    vi.advanceTimersByTime(FINISH_MS)
    expect(loading.phase.value).toBe('idle')
  })

  it('마무리 중에 다시 옮기면 사라지지 않고 이어서 보입니다', () => {
    const loading = createRouteLoading()
    loading.start()
    vi.advanceTimersByTime(SHOW_DELAY_MS)
    loading.finish()
    loading.start()
    expect(loading.phase.value).toBe('loading')
    vi.advanceTimersByTime(FINISH_MS * 2)
    expect(loading.phase.value).toBe('loading')
  })

  it('끝나지 않은 이동이 겹쳐 시작돼도 타이머를 다시 걸지 않습니다', () => {
    const loading = createRouteLoading()
    loading.start()
    vi.advanceTimersByTime(SHOW_DELAY_MS - 100)
    loading.start()
    vi.advanceTimersByTime(100)
    expect(loading.phase.value).toBe('loading')
  })
})
