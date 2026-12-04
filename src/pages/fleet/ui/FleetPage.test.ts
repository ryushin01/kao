import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FLEET_URL } from '@shared/api'
import { fleetFrameFixture } from '@shared/testing'
import { SilentEventSource, mountPage, nuxtTest, preloadRouteComponents } from '@shared/testing/index.nuxt'
import FleetPage from './FleetPage.vue'

vi.mock('@widgets/vehicle-showcase', () => ({ preloadShowcaseScene: vi.fn(async () => {}) }))

// 3D 지도는 fleet-tracker 테스트가 봅니다.
const global = { stubs: { FleetTracker: true } }

beforeEach(() => {
  nuxtTest.reset()
  vi.stubGlobal('EventSource', SilentEventSource)
})
afterEach(() => vi.unstubAllGlobals())
enableAutoUnmount(afterEach)

describe('FleetPage', () => {
  it('받은 관제 화면의 요약과 위험 등급부터 정렬한 조치 대기열을 보여 줍니다', async () => {
    nuxtTest.fetchData.set(FLEET_URL, fleetFrameFixture)
    const wrapper = await mountPage(FleetPage, { global })
    expect(wrapper.get('h1').text()).toBe('관제 센터')
    expect(wrapper.get('.fleet__lead').text()).toContain('등록된 탈것 2대')
    const summary = Object.fromEntries(wrapper.findAll('.fleet__summary > div').map((row) => [row.get('dt').text(), row.get('dd').text()]))
    expect(summary).toMatchObject({ '수신 상태': '연결 중', '조치 필요': '2건', '위험 등급': '1건', '조치 중': '0건' })
    expect(wrapper.findAll('.fleet__issue-list > li > .hud-label > a').map((link) => link.attributes('href'))).toEqual([
      '/fleet/kao-0002',
      '/fleet/kao-0001',
    ])
    // 첫 탈것 화면을 미리 받아 둡니다.
    expect(preloadRouteComponents).toHaveBeenCalledWith('/fleet/kao-0001')
  })

  it('분류를 고르면 대기열과 등록 탈것을 그 분류로 좁히고 화면 낭독기에 알립니다', async () => {
    nuxtTest.fetchData.set(FLEET_URL, fleetFrameFixture)
    const wrapper = await mountPage(FleetPage, { global })
    const radios = wrapper.findAll('input[name="fleet-kind"]')
    expect(radios.map((radio) => radio.attributes('value'))).toEqual(['all', 'sedan', 'supercar'])
    await radios[1]!.setValue()
    expect(wrapper.get('.fleet__filter + [role="status"]').text()).toBe('세단 분류의 탈것 1대를 보여 줍니다.')
    expect(wrapper.findAll('.fleet__vehicles li')).toHaveLength(1)
    expect(wrapper.findAll('.fleet__issue-list > li')).toHaveLength(1)
  })

  it('고른 분류에 문제가 없으면 그렇다고 알립니다', async () => {
    nuxtTest.fetchData.set(FLEET_URL, { ...fleetFrameFixture, vehicles: fleetFrameFixture.vehicles.map((vehicle) => ({ ...vehicle, issues: [] })) })
    const wrapper = await mountPage(FleetPage, { global })
    expect(wrapper.get('.fleet__empty').text()).toContain('지금은 조치할 문제가 없습니다')
    await wrapper.findAll('input[name="fleet-kind"]')[2]!.setValue()
    expect(wrapper.get('.fleet__empty').text()).toBe('슈퍼카 분류에는 지금 조치할 문제가 없습니다.')
  })

  it('관제 데이터를 받지 못하면 경고로 알립니다', async () => {
    const wrapper = await mountPage(FleetPage, { global })
    expect(wrapper.get('[role="alert"]').text()).toBe('관제 데이터를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.')
  })
})
