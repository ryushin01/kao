import { describe, expect, it } from 'vitest'
import { drivingUiFrame, MAX_SPEED } from './driving-ui'

describe('drivingUiFrame', () => {
  it('진행될수록 속도(speedValue·speedControl)와 호(arcValue)가 오릅니다', () => {
    const start = drivingUiFrame(0)
    const middle = drivingUiFrame(0.5)
    const late = drivingUiFrame(0.9)
    expect(start).toMatchObject({ speedValue: 0, arcValue: 20, gear: 'N', pressBoolean: true })
    expect(middle.speedValue).toBe(MAX_SPEED / 2)
    expect(middle.speedControl).toBe(middle.speedValue)
    expect(middle.gear).toBe('D')
    expect(late.speedValue).toBeGreaterThan(middle.speedValue)
    expect(late.arcValue).toBeGreaterThan(middle.arcValue)
  })

  it('끝나면 속도를 끝까지 올리고 페달을 뗍니다', () => {
    expect(drivingUiFrame(0.4, true)).toMatchObject({ speedValue: MAX_SPEED, arcValue: 78, pressBoolean: false, drivingMode: 'Sport' })
  })

  it('범위를 벗어난 진행률은 0~1로 자릅니다', () => {
    expect(drivingUiFrame(-1).speedValue).toBe(0)
    expect(drivingUiFrame(3).speedValue).toBe(MAX_SPEED)
    expect(drivingUiFrame(Number.NaN).speedValue).toBe(0)
  })
})
