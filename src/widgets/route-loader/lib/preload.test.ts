import { afterEach, describe, expect, it, vi } from 'vitest'
import { prefersSavingData, whenIdleAfterLoad } from './preload'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('whenIdleAfterLoad', () => {
  it('첫 화면 뒤 사용자가 아무것도 하지 않으면 fallback 시간이 지나 한가할 때 부릅니다', () => {
    vi.useFakeTimers()
    const idle = vi.fn((callback: () => void) => {
      callback()
      return 1
    })
    vi.stubGlobal('requestIdleCallback', idle)
    const task = vi.fn()
    whenIdleAfterLoad(task, 3000)
    vi.advanceTimersByTime(2999)
    expect(task).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(idle).toHaveBeenCalledOnce()
    expect(task).toHaveBeenCalledOnce()
  })

  it('사용자가 화면을 쓰기 시작하면(포인터·키·터치·휠) 기다리지 않고 한 번만 부릅니다', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestIdleCallback', (callback: () => void) => {
      callback()
      return 1
    })
    const task = vi.fn()
    whenIdleAfterLoad(task, 15_000)
    window.dispatchEvent(new Event('pointermove'))
    window.dispatchEvent(new Event('keydown'))
    expect(task).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(20_000)
    expect(task).toHaveBeenCalledOnce()
  })

  it('취소하면 부르지 않습니다', () => {
    vi.useFakeTimers()
    const task = vi.fn()
    const cancel = whenIdleAfterLoad(task, 1000)
    cancel()
    vi.advanceTimersByTime(5000)
    expect(task).not.toHaveBeenCalled()
  })

  it('데이터 절약 모드면 받지 않습니다', () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { ...navigator, connection: { saveData: true } })
    const task = vi.fn()
    whenIdleAfterLoad(task, 0)
    vi.advanceTimersByTime(10_000)
    expect(task).not.toHaveBeenCalled()
  })
})

describe('prefersSavingData', () => {
  it('connection.saveData가 true일 때만 참입니다', () => {
    expect(prefersSavingData({ connection: { saveData: true } })).toBe(true)
    expect(prefersSavingData({ connection: { saveData: false } })).toBe(false)
    expect(prefersSavingData({ connection: null })).toBe(false)
    expect(prefersSavingData({})).toBe(false)
  })
})
