// [파일 설명] 테스트 전용 Nuxt 대체 모듈의 공개 API입니다. vitest를 불러오므로 스토리가 쓰는 index.ts와 나눕니다.
export { SilentEventSource, clearNuxtData, mountPage, navigateTo, nuxtTest, preloadRouteComponents, useHead } from './nuxt-virtual'
