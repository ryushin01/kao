import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SessionUser } from '@shared/api'
import { clearNuxtData, navigateTo, nuxtTest } from '@shared/testing/index.nuxt'
import { homePathFor, useDemoFallback, useSession, useSessionExpiry } from './session'

const operator: SessionUser = { id: 'user-operator', login: 'operator', name: '관제 요원', role: 'operator', vehicleIds: [] }
const member: SessionUser = { id: 'user-member', login: 'member', name: '회원', role: 'member', vehicleIds: ['kao-0003'] }

beforeEach(() => nuxtTest.reset())

describe('session', () => {
  it('관제 요원은 관제 센터, 회원은 자기 탈것 화면이 첫 화면입니다', () => {
    expect(homePathFor(operator)).toBe('/fleet')
    expect(homePathFor(member)).toBe('/fleet/kao-0003')
    expect(homePathFor({ ...member, vehicleIds: [] })).toBe('/fleet/')
  })

  it('세션을 한 번만 묻고, 데모 대체 여부와 푸시 공개 키를 함께 받습니다', async () => {
    nuxtTest.requestFetch.mockResolvedValue({ user: operator, pushPublicKey: 'key', demoFallback: true })
    const session = useSession()
    expect(session.user.value).toBeNull()
    await session.ensure()
    await session.ensure()
    expect(nuxtTest.requestFetch).toHaveBeenCalledTimes(1)
    expect(nuxtTest.requestFetch).toHaveBeenCalledWith('/api/auth/session')
    expect(session.user.value).toEqual(operator)
    expect(session.pushPublicKey.value).toBe('key')
    expect(useDemoFallback().value).toBe(true)
  })

  it('로그인·로그아웃하면 받은 공개 키는 그대로 두고 사람만 바꿉니다', async () => {
    nuxtTest.requestFetch.mockResolvedValue({ user: null, pushPublicKey: 'key', demoFallback: false })
    const session = useSession()
    await session.refresh()
    session.setUser(member)
    expect(session.user.value).toEqual(member)
    expect(session.pushPublicKey.value).toBe('key')
    session.setUser(null)
    expect(session.user.value).toBeNull()
  })

  it('화면을 연 채 세션이 끝나면 받은 데이터를 비우고 지금 화면으로 돌아오게 로그인 화면으로 보냅니다', () => {
    nuxtTest.route.fullPath = '/fleet/kao-0003?tab=log'
    useSession().setUser(member)
    let expire = () => {}
    mount(defineComponent({ setup: () => ((expire = useSessionExpiry()), () => h('div')) }))
    expire()
    expect(useSession().user.value).toBeNull()
    expect(clearNuxtData).toHaveBeenCalled()
    expect(navigateTo).toHaveBeenCalledWith({ path: '/login', query: { redirect: '/fleet/kao-0003?tab=log' } })
  })
})
