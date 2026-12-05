import { describe, expect, it } from 'vitest'
import { createWindows, toUnit, WINDOW } from './anomaly-window'

describe('toUnit', () => {
  it('높을수록 위험한 지표는 최솟값 0, 경고선 1로 맞춥니다', () => {
    expect(toUnit({ value: 40, min: 40, max: 130, warn: 105, direction: 'high' })).toBe(0)
    expect(toUnit({ value: 105, min: 40, max: 130, warn: 105, direction: 'high' })).toBe(1)
  })

  it('낮을수록 위험한 지표는 최댓값 0, 경고선 1로 맞춥니다', () => {
    expect(toUnit({ value: 100, min: 0, max: 100, warn: 20, direction: 'low' })).toBe(0)
    expect(toUnit({ value: 20, min: 0, max: 100, warn: 20, direction: 'low' })).toBe(1)
  })

  it('경고선이 없는 지표는 보지 않고, 크게 벗어난 값은 잘라 둡니다', () => {
    expect(toUnit({ value: 50, min: 0, max: 100, warn: null, direction: 'high' })).toBeNull()
    expect(toUnit({ value: 1000, min: 0, max: 100, warn: 10, direction: 'high' })).toBe(2)
  })
})

describe('createWindows', () => {
  it('값이 32개 모인 지표만 내놓고, 그 뒤로는 가장 오래된 값을 버립니다', () => {
    const windows = createWindows()
    for (let i = 0; i < WINDOW - 1; i += 1) windows.push('coolant', i)
    expect(windows.full()).toEqual([])
    windows.push('coolant', 31)
    windows.push('coolant', 32)
    const [full] = windows.full()
    expect(full!.window).toHaveLength(WINDOW)
    expect(full!.window[0]).toBe(1)
    expect(full!.window.at(-1)).toBe(32)
  })
})
