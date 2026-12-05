// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEMO_ACCOUNTS } from '../../src/shared/api/contract'
import type { ActionCode, SessionUser } from '../../src/shared/api/contract'
import { VEHICLE_SPECS } from './fleet-specs'
import { frameFor, frameInput, invalidateLiveCaches, recentLiveIssues, recentReadings, RemoteActionError, sendRemoteAction, todaysActions } from './fleet'
import { useStore } from './store'

const operatorAccount = DEMO_ACCOUNTS.find((account) => account.role === 'operator')!
const operator: SessionUser = {
  id: `user-${operatorAccount.login}`,
  login: operatorAccount.login,
  name: operatorAccount.name,
  role: 'operator',
  vehicleIds: VEHICLE_SPECS.map((vehicle) => vehicle.id),
}

const ALL_ACTIONS: ActionCode[] = [
  'cooling-mode',
  'power-limit',
  'speed-limit',
  'tpms-recalibrate',
  'notify-rider',
  'traction-boost',
  'eco-power',
  'dispatch-service',
]

/** 열린 시뮬레이션 문제가 있는 시각을 찾습니다(시뮬레이션은 시간의 순수 함수라 같은 시각엔 같은 문제). */
async function openIssueAt(start: number) {
  for (let now = start; now < start + 86_400_000; now += 60_000) {
    vi.setSystemTime(now)
    invalidateLiveCaches()
    const frame = await frameFor(operator, now)
    for (const vehicle of frame.vehicles) {
      const issue = vehicle.issues.find((item) => item.status === 'open' && item.actions.length > 0)
      if (issue) return { now, vehicleId: vehicle.id, issue }
    }
  }
  throw new Error('열린 문제를 찾지 못했습니다.')
}

afterEach(() => {
  vi.useRealTimers()
  invalidateLiveCaches()
})

describe('sendRemoteAction(시뮬레이션 문제)', () => {
  it('열린 문제에 제안된 조치를 보내면 조치 중으로 바뀌고, 같은 문제에 다시 보내면 409입니다', async () => {
    vi.useFakeTimers()
    const { vehicleId, issue } = await openIssueAt(Date.UTC(2026, 10, 20, 1, 0, 0))
    const response = await sendRemoteAction(operator, vehicleId, issue.id, issue.actions[0]!)
    expect(response.entry.id).toMatch(/-sent$/)
    expect(response.vehicle.id).toBe(vehicleId)
    expect(response.vehicle.issues.find((item) => item.id === issue.id)?.status).not.toBe('open')
    await expect(sendRemoteAction(operator, vehicleId, issue.id, issue.actions[0]!)).rejects.toMatchObject({ statusCode: 409 })
  })

  it('없는 탈것·없는 문제는 404, 제안되지 않은 조치는 422로 거절합니다', async () => {
    vi.useFakeTimers()
    const { vehicleId, issue } = await openIssueAt(Date.UTC(2026, 10, 21, 2, 0, 0))
    await expect(sendRemoteAction(operator, 'kao-9999', issue.id, issue.actions[0]!)).rejects.toMatchObject({ statusCode: 404 })
    await expect(sendRemoteAction(operator, vehicleId, 'no-such-issue', issue.actions[0]!)).rejects.toBeInstanceOf(RemoteActionError)
    const unsuggested = ALL_ACTIONS.find((action) => !issue.actions.includes(action))!
    await expect(sendRemoteAction(operator, vehicleId, issue.id, unsuggested)).rejects.toMatchObject({ statusCode: 422 })
  })
})

describe('관제 기록 기억(1.5초)', () => {
  it('1.5초 안에는 저장소를 다시 읽지 않고, 지나거나 fresh면 다시 읽습니다', async () => {
    invalidateLiveCaches()
    const store = useStore()
    const actions = vi.spyOn(store, 'listActionsSince')
    const readings = vi.spyOn(store, 'listReadingsSince')
    const issues = vi.spyOn(store, 'listLiveIssues')
    const now = Date.UTC(2026, 10, 22, 3, 0, 0)

    await frameInput(now)
    await Promise.all([todaysActions(now + 1000), recentReadings(now + 1000), recentLiveIssues(now + 1000)])
    expect([actions.mock.calls.length, readings.mock.calls.length, issues.mock.calls.length]).toEqual([1, 1, 1])

    await Promise.all([todaysActions(now + 1600), recentReadings(now + 1600), recentLiveIssues(now + 1600)])
    expect([actions.mock.calls.length, readings.mock.calls.length, issues.mock.calls.length]).toEqual([2, 2, 2])

    await frameInput(now + 1700, true)
    expect([actions.mock.calls.length, readings.mock.calls.length, issues.mock.calls.length]).toEqual([3, 3, 3])
    vi.restoreAllMocks()
  })
})
