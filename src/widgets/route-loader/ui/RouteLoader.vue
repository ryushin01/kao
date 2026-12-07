<script setup lang="ts">
// [파일 설명] 화면을 옮길 때의 로딩 화면입니다(Nuxt의 NuxtLoadingIndicator 자리). 300ms 안에 끝나는 이동은 띄우지 않습니다.
// Rive 계기판은 첫 화면을 다 받은 뒤 화면을 쓰기 시작하면(또는 15초 뒤) 한가할 때 미리 받아 두고, 그 전에 옮기면 CSS 로딩 표시로 대신합니다.
import { onBeforeUnmount, onMounted } from 'vue'
import { useNuxtApp } from '#imports'
import { useMotion } from '@shared/lib'
import { preloadDrivingUi, whenIdleAfterLoad } from '../lib/preload'
import { createRouteLoading } from '../model/route-loading'
import LoadingOverlay from './LoadingOverlay.vue'

// Nuxt 앱 인스턴스(훅을 걸 때 씀)
const nuxtApp = useNuxtApp()
// 로딩 상태 기계(대기 → 보임 → 마무리)
const loading = createRouteLoading()
const { paused } = useMotion()

// Nuxt가 화면 이동의 시작·끝에 부르는 훅에 연결합니다. hook은 떼는 함수를 돌려줍니다.
const unhooks = [
  nuxtApp.hook('page:loading:start', () => loading.start()),
  nuxtApp.hook('page:loading:end', () => loading.finish()),
  // 이동 중 오류가 나도 로딩 화면이 남지 않게 합니다.
  nuxtApp.hook('app:error', () => loading.finish()),
]

let cancelPreload = () => {}
onMounted(() => {
  // 첫 사용 뒤 한가할 때 Rive 런타임과 계기판 파일(4MB)을 받아 둡니다(데이터 절약 모드면 받지 않음).
  cancelPreload = whenIdleAfterLoad(() => {
    preloadDrivingUi().catch(() => {
      // 받지 못하면(오프라인 첫 방문 등) CSS 로딩 표시만 씁니다.
    })
  })
})

// 걸어 둔 훅과 타이머를 모두 정리합니다.
onBeforeUnmount(() => {
  cancelPreload()
  for (const unhook of unhooks) unhook()
  loading.dispose()
})
</script>

<template>
  <LoadingOverlay :phase="loading.phase.value" :progress="loading.progress.value" :still="paused" />
</template>
