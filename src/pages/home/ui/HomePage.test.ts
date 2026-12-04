import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ShowroomResponse } from '@shared/api'
import { useDemoFallback } from '@entities/session'
import { MODEL_PROFILES } from '@entities/vehicle'
import { vehicleFixture } from '@shared/testing'
import { mountPage, nuxtTest } from '@shared/testing/index.nuxt'
import HomePage from './HomePage.vue'

// 셰이더 배경과 3D 턴테이블은 각자의 테스트가 봅니다.
const global = { stubs: { EventHorizon: true, VehicleShowcase: true } }
const pick = ({ id, modelId, kind, maker, model, paint, speed, metrics }: typeof vehicleFixture) => ({ id, modelId, kind, maker, model, paint, speed, metrics })
const showroom: ShowroomResponse = {
  vehicles: [pick(vehicleFixture), pick({ ...vehicleFixture, id: 'kao-0002', modelId: 'lamborghini-aventador', kind: 'supercar' })],
  summary: { vehicles: 2, open: 1 },
  demoFallback: true,
}

beforeEach(() => nuxtTest.reset())
enableAutoUnmount(afterEach)

describe('HomePage', () => {
  it('등록 탈것 수와 조치 필요 건수를 보여 주고, 데모 대체 중이면 앱에 알립니다', async () => {
    nuxtTest.fetchData.set('/api/showroom', showroom)
    const wrapper = await mountPage(HomePage, { global })
    expect(wrapper.get('h1').text()).toContain('돌이킬 수 없는 지점에')
    const stats = wrapper.findAll('.hero__stats dd').map((dd) => dd.text())
    expect(stats).toEqual(['2대', '1건', '0.5초'])
    expect(wrapper.get('.finale__title').text()).toBe('지금 달리고 있는 2대를 보러 가세요')
    expect(useDemoFallback().value).toBe(true)
  })

  it('분류를 고르면 그 분류의 대표 모델 사양을 보여 줍니다', async () => {
    nuxtTest.fetchData.set('/api/showroom', showroom)
    const wrapper = await mountPage(HomePage, { global })
    const spec = () => wrapper.get('.spec .spec__wide dd').text()
    expect(spec()).toBe(`슈퍼카 · ${MODEL_PROFILES['lamborghini-aventador'].displayName}`)
    await wrapper.get('input[name="home-category"][value="sedan"]').setValue()
    expect(spec()).toBe(`세단 · ${MODEL_PROFILES['genesis-g80'].displayName}`)
  })

  it('소개 데이터를 받지 못해도 소개 글과 관제 센터 링크는 보여 줍니다', async () => {
    const wrapper = await mountPage(HomePage, { global })
    expect(wrapper.find('.hero__stats').exists()).toBe(false)
    expect(wrapper.find('.model-picker').exists()).toBe(false)
    expect(wrapper.get('.finale__title').text()).toBe('지금 달리고 있는 탈것을 보러 가세요')
    expect(wrapper.get('.finale a').attributes('href')).toBe('/fleet')
  })
})
