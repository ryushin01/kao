<script setup lang="ts">
// [파일 설명] Nuxt의 오류 화면 자리. 없는 주소(404)·서버 오류를 사건의 지평선 화면(NotFoundPage)으로 보여 줍니다.
import type { NuxtError } from '#app'
import { NotFoundPage } from '@pages/not-found'

// Nuxt가 오류 정보를 error prop으로 넘깁니다.
defineProps<{ error: NuxtError }>()
</script>

<template>
  <NotFoundPage :error="error" />
</template>
