import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { DrivingUiAssets } from '../lib/preload'
import type { DrivingUiPlayerOptions } from '../lib/rive-player'
import LoadingOverlay from './LoadingOverlay.vue'

function fakeAssets() {
  const player = { setProgress: vi.fn(), finish: vi.fn(), destroy: vi.fn() }
  const calls: DrivingUiPlayerOptions[] = []
  const assets: DrivingUiAssets = {
    createPlayer: (_canvas, options) => {
      calls.push(options)
      return player
    },
  }
  return { assets, player, calls }
}

describe('LoadingOverlay', () => {
  it('숨어 있을 때도 알림 영역은 두되 비워 두고, 보이면 "화면을 불러오는 중"을 알립니다', async () => {
    const wrapper = mount(LoadingOverlay, { props: { phase: 'idle', progress: 0, getAssets: () => null } })
    expect(wrapper.get('[role="status"]').text()).toBe('')
    expect(wrapper.find('canvas').exists()).toBe(false)

    await wrapper.setProps({ phase: 'loading' })
    expect(wrapper.get('[role="status"]').text()).toBe('화면을 불러오는 중')
  })

  it('Rive를 아직 받지 않았으면 CSS 로딩 표시로 대신합니다', async () => {
    const wrapper = mount(LoadingOverlay, { props: { phase: 'loading', progress: 0.5, getAssets: () => null } })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.route-loader__fallback').exists()).toBe(true)
    expect(wrapper.get('canvas').classes()).not.toContain('route-loader__canvas--ready')
  })

  it('받아 두었으면 계기판을 그리고, 캔버스는 화면 낭독기에서 숨기며 초점을 가져가지 않습니다', async () => {
    const { assets, calls } = fakeAssets()
    const wrapper = mount(LoadingOverlay, { props: { phase: 'loading', progress: 0.2, getAssets: () => assets }, attachTo: document.body })
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    calls[0]?.onReady?.()
    await wrapper.vm.$nextTick()
    const canvas = wrapper.get('canvas')
    expect(canvas.attributes('aria-hidden')).toBe('true')
    expect(canvas.attributes('tabindex')).toBeUndefined()
    expect(wrapper.find('.route-loader__fallback').exists()).toBe(false)
    expect(document.activeElement).toBe(document.body)
    wrapper.unmount()
  })

  it('진행률과 마무리를 계기판에 넘기고, 사라지면 플레이어를 정리합니다', async () => {
    const { assets, player, calls } = fakeAssets()
    const wrapper = mount(LoadingOverlay, { props: { phase: 'loading', progress: 0.1, getAssets: () => assets } })
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]?.still).toBe(false)

    await wrapper.setProps({ progress: 0.6 })
    expect(player.setProgress).toHaveBeenLastCalledWith(0.6)
    await wrapper.setProps({ phase: 'finishing', progress: 1 })
    expect(player.finish).toHaveBeenCalledOnce()
    await wrapper.setProps({ phase: 'idle', progress: 0 })
    expect(player.destroy).toHaveBeenCalledOnce()
    expect(wrapper.get('[role="status"]').text()).toBe('')
  })

  it('동작 줄이기면 멈춘 한 장면(still)으로 그리고 CSS 움직임도 끕니다', async () => {
    const { assets, calls } = fakeAssets()
    const wrapper = mount(LoadingOverlay, { props: { phase: 'loading', progress: 0, still: true, getAssets: () => assets } })
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]?.still).toBe(true)
    expect(wrapper.classes()).toContain('route-loader--still')
  })
})
