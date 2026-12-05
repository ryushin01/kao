import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionUser } from '@shared/api'
import { useSession } from '@entities/session'
import { clearNuxtData, navigateTo, nuxtTest } from '@shared/testing/index.nuxt'
import SiteHeader from './SiteHeader.vue'

vi.mock('@shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/api')>()),
  logout: vi.fn(async () => ({ ok: true })),
}))

const operator: SessionUser = { id: 'user-operator', login: 'operator', name: '관제 요원', role: 'operator', vehicleIds: [] }
const member: SessionUser = { id: 'user-member', login: 'member', name: '가상 회원', role: 'member', vehicleIds: ['kao-0003'] }
const links = (wrapper: ReturnType<typeof mount>) =>
  wrapper
    .get('nav')
    .findAll('a')
    .map((a) => [a.text(), a.attributes('href')])

beforeEach(() => nuxtTest.reset())
afterEach(() => vi.useRealTimers())

describe('SiteHeader', () => {
  it('로그인하지 않았으면 로그인 링크를 보여 줍니다', () => {
    const wrapper = mount(SiteHeader)
    expect(links(wrapper)).toEqual([
      ['소개', '/'],
      ['로그인', '/login'],
    ])
    expect(wrapper.find('button').text()).not.toContain('로그아웃')
  })

  it('관제 요원은 관제 센터, 회원은 내 탈것으로 가는 링크와 이름을 보여 줍니다', () => {
    useSession().setUser(operator)
    expect(links(mount(SiteHeader))[1]).toEqual(['관제 센터', '/fleet'])

    useSession().setUser(member)
    const wrapper = mount(SiteHeader)
    expect(links(wrapper)[1]).toEqual(['내 탈것', '/fleet/kao-0003'])
    expect(wrapper.get('.site-header__user').text()).toBe('로그인: 가상 회원')
  })

  it('마운트한 뒤에 시계를 1초마다 고칩니다', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.UTC(2026, 11, 5, 3, 0, 0))
    const wrapper = mount(SiteHeader)
    const clock = () => wrapper.get('.site-header__clock .tabular').text()
    await flushPromises()
    const first = clock()
    expect(first).not.toBe('--:--:--')
    await vi.advanceTimersByTimeAsync(1000)
    expect(clock()).not.toBe(first)
    wrapper.unmount()
  })

  it('로그아웃하면 받은 데이터를 비우고 소개 화면으로 갑니다', async () => {
    useSession().setUser(operator)
    const wrapper = mount(SiteHeader)
    const logout = wrapper.findAll('button').find((button) => button.text() === '로그아웃')!
    await logout.trigger('click')
    await flushPromises()
    expect(useSession().user.value).toBeNull()
    expect(clearNuxtData).toHaveBeenCalled()
    expect(navigateTo).toHaveBeenCalledWith('/')
  })
})
