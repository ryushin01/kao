import { Suspense, defineComponent, h, reactive, ref, shallowRef } from 'vue'
import type { Component, Ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import type { MountingOptions } from '@vue/test-utils'
import { vi } from 'vitest'

/**
 * 테스트 전용: Nuxt 가상 모듈(`#imports`, `#components`)을 대신하는 모듈(vitest.config.ts의 alias가 이 파일로 연결).
 * 이 모듈이 없으면 테스트가 불러오지 않은 페이지·위젯을 커버리지 단계에서 변환하지 못해 "Failed to parse … Excluding it
 * from coverage"로 집계에서 빠졌습니다. 페이지·위젯 테스트는 아래 값을 바꾸고(`nuxtTest`) 부른 함수를 확인합니다.
 */

const states = new Map<string, Ref<unknown>>()

export const nuxtTest = {
  /** useRoute()가 돌려주는 경로 */
  route: reactive({ path: '/', fullPath: '/', query: {} as Record<string, string | undefined>, params: {} as Record<string, string> }),
  /** useFetch()가 돌려주는 data(주소마다) */
  fetchData: new Map<string, unknown>(),
  /** useRequestFetch()로 보낸 요청의 응답 */
  requestFetch: vi.fn<(url: string) => Promise<unknown>>(),
  hooks: new Map<string, Set<() => void>>(),
  /** useNuxtApp().hook으로 건 함수를 부릅니다. */
  callHook(name: string) {
    for (const fn of this.hooks.get(name) ?? []) fn()
  },
  reset() {
    states.clear()
    this.fetchData.clear()
    this.hooks.clear()
    this.requestFetch.mockReset()
    Object.assign(this.route, { path: '/', fullPath: '/', query: {}, params: {} })
    vi.clearAllMocks()
  },
}

export function useState<T>(key: string, init: () => T): Ref<T> {
  if (!states.has(key)) states.set(key, ref(init()))
  return states.get(key) as Ref<T>
}

export const useRoute = () => nuxtTest.route
export const useHead = vi.fn<(input: { title: string | (() => string) }) => void>()
export const navigateTo = vi.fn(async (_to: unknown) => {})
export const clearNuxtData = vi.fn()
export const preloadRouteComponents = vi.fn(async (_path: string) => {})
export const useRequestFetch =
  () =>
  <T>(url: string) =>
    nuxtTest.requestFetch(url) as Promise<T>
export const useFetch = vi.fn(async (url: string) => ({ data: shallowRef(nuxtTest.fetchData.get(url) ?? null) }))
export const createError = (input: { statusCode: number; message: string }) => Object.assign(new Error(input.message), input)
export const useNuxtApp = () => ({
  hook(name: string, fn: () => void) {
    const set = nuxtTest.hooks.get(name) ?? new Set()
    set.add(fn)
    nuxtTest.hooks.set(name, set)
    return () => set.delete(fn)
  },
})

/** NuxtLink 대신 그냥 링크를 그립니다. */
export const NuxtLink = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h('a', { href: props.to }, slots.default?.())
  },
})

/** NuxtPage 자리(화면 내용은 각 페이지 테스트가 확인) */
export const NuxtPage = defineComponent({ setup: () => () => h('div', { 'data-testid': 'nuxt-page' }) })

/** setup에서 useFetch를 기다리는 페이지를 Suspense 안에 그리고, 다 그릴 때까지 기다립니다. */
export async function mountPage(page: Component, options: Pick<MountingOptions<object>, 'global' | 'attachTo'> = {}) {
  const wrapper = mount(defineComponent({ setup: () => () => h(Suspense, null, { default: () => h(page) }) }), options)
  await flushPromises()
  return wrapper
}

/** 실시간 관제 스트림 대신 아무것도 받지 않는 EventSource(vi.stubGlobal로 넣음) */
export class SilentEventSource {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  readyState = SilentEventSource.CONNECTING
  constructor(readonly url: string) {}
  addEventListener() {}
  close() {
    this.readyState = SilentEventSource.CLOSED
  }
}
