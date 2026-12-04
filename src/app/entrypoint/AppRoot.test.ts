import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionUser } from '@shared/api'
import { rememberSignedInUser, savePageForOffline } from '@shared/lib'
import { useDemoFallback, useSession } from '@entities/session'
import { nuxtTest } from '@shared/testing/index.nuxt'
import AppRoot from './AppRoot.vue'

// 서비스 워커·저장소 동작은 shared/lib/offline 테스트가 보고, 여기서는 언제 부르는지만 봅니다.
vi.mock('@shared/lib', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/lib')>()),
  registerOfflineSupport: vi.fn(async () => {}),
  rememberSignedInUser: vi.fn(async () => {}),
  savePageForOffline: vi.fn(async () => {}),
}))

const global = { stubs: { SiteHeader: true, SiteFooter: true, RouteLoader: true } }
const member: SessionUser = { id: 'user-member', login: 'member01', name: '가상 회원 01', role: 'member', vehicleIds: ['kao-0001'] }
const notice = (wrapper: ReturnType<typeof mount>) => wrapper.get('.offline-notice').text()

beforeEach(() => nuxtTest.reset())
enableAutoUnmount(afterEach)

describe('AppRoot', () => {
  it('본문 바로가기와 늘 있는 알림 영역을 두고, 연결이 끊기면 오프라인이라고 알립니다', async () => {
    const wrapper = mount(AppRoot, { global })
    await flushPromises()
    expect(wrapper.get('a.skip-link').attributes('href')).toBe('#main')
    expect(wrapper.get('.offline-notice').attributes('role')).toBe('status')
    expect(notice(wrapper)).toBe('')

    window.dispatchEvent(new Event('offline'))
    await flushPromises()
    expect(notice(wrapper)).toContain('오프라인입니다.')
    window.dispatchEvent(new Event('online'))
    await flushPromises()
    expect(notice(wrapper)).toBe('')
  })

  it('운영 DB 대신 데모 시뮬레이션으로 보여 주는 중이면 안내합니다', async () => {
    useDemoFallback().value = true
    const wrapper = mount(AppRoot, { global })
    await flushPromises()
    expect(notice(wrapper)).toContain('데모 시뮬레이션으로 보여 드립니다')
  })

  it('로그인한 사람과 그 첫 화면을 오프라인 저장소에 알립니다', async () => {
    useSession().setUser(member)
    mount(AppRoot, { global })
    await flushPromises()
    expect(rememberSignedInUser).toHaveBeenCalledWith('user-member', '/fleet/kao-0001')
  })

  it('화면을 옮기면 새 본문으로 초점을 보내고 그 화면을 오프라인용으로 저장합니다', async () => {
    const wrapper = mount(AppRoot, { global, attachTo: document.body })
    await flushPromises()
    nuxtTest.route.path = '/fleet'
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('main').element)
    expect(savePageForOffline).toHaveBeenCalled()
  })
})
