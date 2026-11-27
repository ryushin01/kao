<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useNuxtApp } from '#imports'
import { useMotion } from '@shared/lib'
import { preloadDrivingUi, whenIdleAfterLoad } from '../lib/preload'
import { createRouteLoading } from '../model/route-loading'
import LoadingOverlay from './LoadingOverlay.vue'

/**
 * 화면을 옮길 때의 로딩 화면입니다(NuxtLoadingIndicator 자리). 300ms 안에 끝나는 이동은 띄우지 않습니다.
 * Rive 계기판은 첫 화면을 다 받은 뒤 화면을 쓰기 시작하면(또는 15초 뒤) 한가할 때 미리 받아 두고, 그 전에 옮기면 CSS 로딩 표시로 대신합니다.
 */
const nuxtApp = useNuxtApp()
const loading = createRouteLoading()
const { paused } = useMotion()

const unhooks = [
  nuxtApp.hook('page:loading:start', () => loading.start()),
  nuxtApp.hook('page:loading:end', () => loading.finish()),
  // 이동 중 오류가 나도 로딩 화면이 남지 않게 합니다.
  nuxtApp.hook('app:error', () => loading.finish()),
]

let cancelPreload = () => {}
onMounted(() => {
  cancelPreload = whenIdleAfterLoad(() => {
    preloadDrivingUi().catch(() => {
      // 받지 못하면(오프라인 첫 방문 등) CSS 로딩 표시만 씁니다.
    })
  })
})

onBeforeUnmount(() => {
  cancelPreload()
  for (const unhook of unhooks) unhook()
  loading.dispose()
})
</script>

<template>
  <LoadingOverlay :phase="loading.phase.value" :progress="loading.progress.value" :still="paused" />
</template>
