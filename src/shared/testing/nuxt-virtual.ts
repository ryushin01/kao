// [파일 설명] 테스트 전용: Nuxt 가상 모듈('#imports', '#components')을 대신하는 모듈입니다(vitest.config.ts의 alias가 이 파일로 연결).
// '#imports'는 Nuxt가 빌드할 때 만들어 주는 가상 모듈이라 Vitest만으로는 찾을 수 없습니다. 그래서 같은 이름의 함수를 가짜로 만들어 둡니다.
// 이 모듈이 없으면 테스트가 불러오지 않은 페이지·위젯을 커버리지 단계에서 변환하지 못해 "Failed to parse … Excluding it
// from coverage"로 집계에서 빠졌습니다. 페이지·위젯 테스트는 아래 값을 바꾸고(nuxtTest) 부른 함수를 확인합니다.
// vi.fn()은 불린 횟수·인자를 기록하는 가짜 함수(모의 함수)입니다.
import { Suspense, defineComponent, h, reactive, ref, shallowRef } from 'vue'
import type { Component, Ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import type { MountingOptions } from '@vue/test-utils'
import { vi } from 'vitest'

// useState가 키마다 돌려줄 상태를 담는 저장소(테스트마다 reset으로 비움)
const states = new Map<string, Ref<unknown>>()

// 테스트가 직접 바꾸는 가짜 Nuxt 상태
export const nuxtTest = {
  /** useRoute()가 돌려주는 경로. reactive라 값을 바꾸면 화면이 반응합니다. */
  route: reactive({ path: '/', fullPath: '/', query: {} as Record<string, string | undefined>, params: {} as Record<string, string> }),
  /** useFetch()가 돌려주는 data(주소마다) */
  fetchData: new Map<string, unknown>(),
  /** useRequestFetch()로 보낸 요청의 응답 */
  requestFetch: vi.fn<(url: string) => Promise<unknown>>(),
  // nuxtApp.hook으로 건 함수들(로딩 시작·끝 등)
  hooks: new Map<string, Set<() => void>>(),
  /** useNuxtApp().hook으로 건 함수를 부릅니다(테스트가 '화면 이동 시작' 같은 순간을 흉내 냄). */
  callHook(name: string) {
    for (const fn of this.hooks.get(name) ?? []) fn()
  },
  // 테스트 사이에 상태가 새지 않게 모두 처음으로 되돌립니다.
  reset() {
    states.clear()
    this.fetchData.clear()
    this.hooks.clear()
    this.requestFetch.mockReset()
    Object.assign(this.route, { path: '/', fullPath: '/', query: {}, params: {} })
    vi.clearAllMocks()
  },
}

// Nuxt의 useState 흉내: 같은 키면 같은 ref를 돌려줍니다.
export function useState<T>(key: string, init: () => T): Ref<T> {
  if (!states.has(key)) states.set(key, ref(init()))
  return states.get(key) as Ref<T>
}

// 그 밖의 Nuxt 함수들의 가짜 판. 테스트가 불렸는지(toHaveBeenCalled) 확인합니다.
export const useRoute = () => nuxtTest.route
export const useHead = vi.fn<(input: { title: string | (() => string) }) => void>()
export const navigateTo = vi.fn(async (_to: unknown) => {})
export const clearNuxtData = vi.fn()
export const preloadRouteComponents = vi.fn(async (_path: string) => {})
// useRequestFetch는 요청 함수를 돌려주는 함수라 화살표 두 겹입니다.
export const useRequestFetch =
  () =>
  <T>(url: string) =>
    nuxtTest.requestFetch(url) as Promise<T>
export const useFetch = vi.fn(async (url: string) => ({ data: shallowRef(nuxtTest.fetchData.get(url) ?? null) }))
// createError: 상태 코드가 붙은 Error를 만듭니다.
export const createError = (input: { statusCode: number; message: string }) => Object.assign(new Error(input.message), input)
export const useNuxtApp = () => ({
  hook(name: string, fn: () => void) {
    const set = nuxtTest.hooks.get(name) ?? new Set()
    set.add(fn)
    nuxtTest.hooks.set(name, set)
    return () => set.delete(fn)
  },
})

/** NuxtLink 대신 그냥 링크를 그립니다. h()는 템플릿 없이 가상 DOM 요소를 만드는 Vue 함수입니다. */
export const NuxtLink = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h('a', { href: props.to }, slots.default?.())
  },
})

/** NuxtPage 자리(화면 내용은 각 페이지 테스트가 확인) */
export const NuxtPage = defineComponent({ setup: () => () => h('div', { 'data-testid': 'nuxt-page' }) })

/**
 * setup에서 useFetch를 기다리는(await) 페이지를 Suspense 안에 그리고, 다 그릴 때까지 기다립니다.
 * Vue는 setup이 비동기인 컴포넌트를 Suspense 안에서만 그릴 수 있습니다.
 */
export async function mountPage(page: Component, options: Pick<MountingOptions<object>, 'global' | 'attachTo'> = {}) {
  const wrapper = mount(defineComponent({ setup: () => () => h(Suspense, null, { default: () => h(page) }) }), options)
  // flushPromises: 대기 중인 Promise를 모두 끝냅니다.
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
