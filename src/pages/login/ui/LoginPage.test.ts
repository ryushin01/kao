import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SessionUser } from '@shared/api'
import { LoginForm } from '@features/auth'
import { navigateTo, nuxtTest, useHead } from '@shared/testing/index.nuxt'
import LoginPage from './LoginPage.vue'

const member: SessionUser = { id: 'user-member', login: 'member', name: '회원', role: 'member', vehicleIds: ['kao-0003'] }

beforeEach(() => {
  nuxtTest.reset()
  nuxtTest.requestFetch.mockResolvedValue({ user: member, pushPublicKey: null, demoFallback: false })
})

describe('LoginPage', () => {
  it('제목과 안내를 보여 줍니다', () => {
    const wrapper = mount(LoginPage)
    expect(wrapper.get('h1').text()).toBe('로그인')
    expect(useHead).toHaveBeenCalledWith({ title: '로그인 — KAO' })
  })

  it('로그인하면 돌아갈 화면이 없을 때 역할별 첫 화면으로 갑니다', async () => {
    const wrapper = mount(LoginPage)
    wrapper.getComponent(LoginForm).vm.$emit('success', member)
    await flushPromises()
    expect(nuxtTest.requestFetch).toHaveBeenCalledWith('/api/auth/session')
    expect(navigateTo).toHaveBeenCalledWith('/fleet/kao-0003')
  })

  it('같은 사이트의 돌아갈 화면으로만 갑니다', async () => {
    nuxtTest.route.query = { redirect: '/fleet/kao-0003?tab=log' }
    const wrapper = mount(LoginPage)
    wrapper.getComponent(LoginForm).vm.$emit('success', member)
    await flushPromises()
    expect(navigateTo).toHaveBeenCalledWith('/fleet/kao-0003?tab=log')

    nuxtTest.route.query = { redirect: 'https://evil.example/' }
    wrapper.getComponent(LoginForm).vm.$emit('success', member)
    await flushPromises()
    expect(navigateTo).toHaveBeenLastCalledWith('/fleet/kao-0003')
  })
})
