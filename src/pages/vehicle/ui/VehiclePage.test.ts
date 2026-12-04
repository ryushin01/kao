import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionUser } from '@shared/api'
import { FLEET_URL } from '@shared/api'
import { useSession } from '@entities/session'
import { MODEL_PROFILES } from '@entities/vehicle'
import { fleetFrameFixture, vehicleFixture } from '@shared/testing'
import { SilentEventSource, mountPage, nuxtTest, useHead } from '@shared/testing/index.nuxt'
import VehiclePage from './VehiclePage.vue'

// 3D 지도·미니어처·지표 이력 차트는 각자의 테스트가 봅니다.
const global = { stubs: { FleetTracker: true, VehicleShowcase: true, MetricHistory: true } }
const operator: SessionUser = { id: 'user-operator', login: 'operator', name: '관제 요원', role: 'operator', vehicleIds: [] }
const member: SessionUser = { id: 'user-member', login: 'member02', name: '가상 회원 02', role: 'member', vehicleIds: ['kao-0002'] }

beforeEach(() => {
  nuxtTest.reset()
  nuxtTest.fetchData.set(FLEET_URL, fleetFrameFixture)
  vi.stubGlobal('EventSource', SilentEventSource)
})
afterEach(() => vi.unstubAllGlobals())
enableAutoUnmount(afterEach)

describe('VehiclePage', () => {
  it('탈것의 상태·속도 제한과 이 탈것의 조치 기록만 보여 줍니다', async () => {
    useSession().setUser(member)
    nuxtTest.route.params = { id: 'kao-0002' }
    const wrapper = await mountPage(VehiclePage, { global })
    expect(wrapper.get('h1').text()).toBe(MODEL_PROFILES['lamborghini-aventador'].displayName)
    expect(wrapper.get('.vehicle__head .hud-label').text()).toBe('K-0002 · 슈퍼카 · 가상 회원 02')
    expect(wrapper.get('.vehicle__cap').text()).toBe('속도 제한 80 km/h 적용 중')
    expect(wrapper.get('.vehicle__source').text()).toBe('시뮬레이션')
    // 회원은 관제 센터 대신 소개로 돌아갑니다.
    expect(wrapper.get('.vehicle__crumbs a').attributes('href')).toBe('/')
    const title = useHead.mock.calls[0]?.[0].title
    expect(typeof title === 'function' ? title() : title).toBe(`${MODEL_PROFILES['lamborghini-aventador'].displayName} — KAO 관제`)
  })

  it('관제 요원에게는 관제 센터로 가는 경로를, 문제가 없으면 그렇다고 보여 줍니다', async () => {
    useSession().setUser(operator)
    nuxtTest.route.params = { id: 'kao-0001' }
    nuxtTest.fetchData.set(FLEET_URL, { ...fleetFrameFixture, vehicles: [{ ...vehicleFixture, issues: [], gps: { lat: 37.5, lng: 127, onRoute: false } }] })
    const wrapper = await mountPage(VehiclePage, { global })
    expect(wrapper.get('.vehicle__crumbs a').attributes('href')).toBe('/fleet')
    expect(wrapper.get('.vehicle__empty').text()).toBe('감지된 문제가 없습니다. 모든 지표가 기준 안에 있습니다.')
    expect(wrapper.get('.vehicle__state').text()).toContain('에서 벗어남 · GPS 37.50000, 127.00000')
  })

  it('등록되지 않은 탈것이면 404 오류를 냅니다', async () => {
    nuxtTest.route.params = { id: 'kao-9999' }
    const errors: unknown[] = []
    await mountPage(VehiclePage, { global: { ...global, config: { errorHandler: (error) => void errors.push(error) } } })
    expect(errors).toEqual([expect.objectContaining({ statusCode: 404, message: '등록되지 않은 탈것입니다.' })])
  })
})
