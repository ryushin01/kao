<script setup lang="ts">
// [파일 설명] 로그인 화면(/login). 폼은 features/auth의 LoginForm이 맡고, 여기서는 성공한 뒤 어디로 갈지만 정합니다.
import { navigateTo, useHead, useRoute } from '#imports'
import { FLEET_SIZE } from '@shared/api'
import type { SessionUser } from '@shared/api'
import { HudPanel } from '@shared/ui'
import { homePathFor, useSession } from '@entities/session'
import { LoginForm } from '@features/auth'
import { safeRedirect } from '../lib/safe-redirect'

useHead({ title: '로그인 — KAO' })

const route = useRoute()
const session = useSession()

async function onSuccess(user: SessionUser) {
  // 세션 상태를 바로 바꾸고, 서버에서 푸시 키 등 나머지 세션 정보를 다시 받습니다.
  session.setUser(user)
  await session.refresh()
  // ?redirect= 주소가 같은 사이트 안의 경로일 때만 그리로, 아니면 역할별 첫 화면으로 갑니다(열린 리디렉트 방지).
  await navigateTo(safeRedirect(route.query.redirect) ?? homePathFor(user))
}
</script>

<template>
  <div class="login-page">
    <!-- as="div": 패널을 section이 아닌 div로 그립니다(화면에 영역이 하나뿐이라 이름 붙은 영역이 필요 없음). -->
    <HudPanel as="div" class="login-page__panel">
      <p class="hud-label">Access</p>
      <h1 class="login-page__title">로그인</h1>
      <p class="login-page__lead">관제 요원은 등록된 {{ FLEET_SIZE }}대 전체를, 회원은 자기 탈것의 상태와 알림을 봅니다.</p>
      <LoginForm @success="onSuccess" />
    </HudPanel>
  </div>
</template>

<style scoped>
.login-page {
  display: grid;
  place-items: start center;
  min-height: calc(100svh - var(--header-height));
  padding: var(--space-12) var(--gutter);
}

.login-page__panel {
  display: grid;
  gap: var(--space-4);
  width: min(100%, 34rem);
}

.login-page__title {
  font-size: clamp(2rem, 6vw, 3rem);
  font-weight: 800;
}

.login-page__lead {
  color: var(--color-text-muted);
}
</style>
