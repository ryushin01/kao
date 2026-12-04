import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { nuxtTest, useHead } from '@shared/testing/index.nuxt'
import NotFoundPage from './NotFoundPage.vue'

// 셰이더 배경과 헤더·푸터는 각자의 테스트가 봅니다.
const stubs = { EventHorizon: true, SiteHeader: true, SiteFooter: true }

beforeEach(() => nuxtTest.reset())

describe('NotFoundPage', () => {
  it('없는 화면이면 찾을 수 없다고 알리고 관제 센터로 돌아가는 링크를 줍니다', () => {
    const wrapper = mount(NotFoundPage, { props: { error: { statusCode: 404 } }, global: { stubs } })
    expect(wrapper.get('h1').text()).toBe('사건의 지평선 너머로 사라진 화면입니다')
    expect(wrapper.text()).toContain('Signal lost · 404')
    expect(wrapper.get('a.not-found__link').attributes('href')).toBe('/fleet')
    expect(wrapper.get('a.skip-link').attributes('href')).toBe('#main')
  })

  it('그 밖의 오류는 신호가 끊겼다고 알리고, 제목도 오류로 바꿉니다', () => {
    const wrapper = mount(NotFoundPage, { props: { error: {} }, global: { stubs } })
    expect(wrapper.get('h1').text()).toBe('관제 신호가 끊겼습니다')
    expect(wrapper.text()).toContain('Signal lost · 500')
    const title = useHead.mock.calls[0]?.[0].title
    expect(typeof title === 'function' ? title() : title).toBe('오류 — KAO')
  })
})
