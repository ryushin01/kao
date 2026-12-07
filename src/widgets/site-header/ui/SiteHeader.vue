<script setup lang="ts">
// [파일 설명] 머리글(sticky): 로고, 주요 메뉴, 한국 시각 시계, 애니메이션 정지 버튼, 로그인했으면 위험 알림 버튼·이름·로그아웃.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { NuxtLink } from '#components'
import { navigateTo } from '#imports'
import { formatClock } from '@shared/lib'
import { homePathFor, useForgetSession, useSession } from '@entities/session'
import { LogoutButton } from '@features/auth'
import { usePush } from '../model/use-push'
import PushToggle from './PushToggle.vue'
import MotionToggle from './MotionToggle.vue'

const session = useSession()
const user = session.user
// 웹 푸시 구독 상태와 켜고 끄기(공개 키는 세션 응답에 실려 옴)
const push = usePush(() => session.pushPublicKey.value)
const forgetSession = useForgetSession()
// 시계. 서버가 그린 시각과 브라우저 시각이 달라 하이드레이션이 어긋나지 않도록, 마운트 뒤에 채웁니다(그 전에는 --:--:--).
const now = ref<number | null>(null)
let timer: ReturnType<typeof setInterval> | undefined

// 로그인했으면 역할에 맞는 작업 화면 링크(관제 센터 또는 내 탈것)
const workspace = computed(() => (user.value ? { to: homePathFor(user.value), label: user.value.role === 'operator' ? '관제 센터' : '내 탈것' } : null))

// 1초마다 시계를 갱신합니다.
onMounted(() => {
  now.value = Date.now()
  timer = setInterval(() => (now.value = Date.now()), 1000)
})
onBeforeUnmount(() => clearInterval(timer))

// 로그아웃이 끝나면 이 기기의 이전 사람 데이터를 지우고 소개 화면으로 갑니다.
async function onLoggedOut() {
  forgetSession()
  await navigateTo('/')
}
</script>

<template>
  <header class="site-header">
    <div class="site-header__inner">
      <NuxtLink to="/" class="site-header__brand">
        <!-- 로고는 옆 글자 'KAO'가 이름을 말하므로 장식 이미지(alt="")로 둡니다. -->
        <img class="site-header__mark" src="/favicon.svg" alt="" width="28" height="28" />
        <span class="site-header__name">KAO</span>
        <span class="site-header__full">Kinetic Aero One</span>
      </NuxtLink>
      <!-- 주요 메뉴(nav에 이름을 붙여 화면 낭독기의 영역 목록에 보임) -->
      <nav class="site-header__nav" aria-label="주요 메뉴">
        <ul>
          <li><NuxtLink to="/">소개</NuxtLink></li>
          <li v-if="workspace">
            <NuxtLink :to="workspace.to">{{ workspace.label }}</NuxtLink>
          </li>
          <li v-else><NuxtLink to="/login">로그인</NuxtLink></li>
        </ul>
      </nav>
      <div class="site-header__tools">
        <p class="site-header__clock hud-label">
          <span>KST</span>
          <span class="tabular">{{ now === null ? '--:--:--' : formatClock(now) }}</span>
        </p>
        <MotionToggle />
        <template v-if="user">
          <PushToggle :push="push" />
          <!-- '로그인: '은 화면 낭독기에만 읽어 줍니다. -->
          <p class="site-header__user"><span class="visually-hidden">로그인: </span>{{ user.name }}</p>
          <!-- 로그아웃 전에 이 브라우저의 알림 구독을 지웁니다(로그아웃 뒤에는 서버가 누군지 몰라 못 지움). -->
          <LogoutButton :before-logout="push.clear" @done="onLoggedOut" />
        </template>
      </div>
    </div>
  </header>
</template>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  border-bottom: 1px solid var(--color-line);
  background: rgb(0 0 0 / 78%);

  /* 뒤 내용이 흐리게 비치는 유리 효과 */
  backdrop-filter: blur(10px);
}

.site-header__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-6);
  max-width: var(--content-max);
  min-height: var(--header-height);
  margin: 0 auto;
  padding: var(--space-2) var(--gutter);
}

.site-header__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 2.75rem;
  text-decoration: none;
}

/* 파비콘과 같은 눈금 타코미터. 링크 이름은 옆 글자(KAO)가 맡아 그림은 꾸밈입니다. */
.site-header__mark {
  display: block;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 0.375rem;
}

.site-header__name {
  font-family: var(--font-mono);
  font-weight: 700;
  letter-spacing: 0.3em;
}

.site-header__full {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.site-header__nav ul {
  display: flex;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.site-header__nav a {
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 var(--space-3);
  font-size: 0.9375rem;
  text-decoration: none;
  color: var(--color-text-muted);
}

.site-header__nav a:hover,
.site-header__nav a[aria-current='page'] {
  color: var(--color-text);
}

.site-header__nav a[aria-current='page'] {
  box-shadow: inset 0 -2px 0 var(--color-crimson-text);
}

.site-header__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2) var(--space-3);
  margin-left: auto;
}

.site-header__clock {
  display: flex;
  gap: var(--space-2);
}

.site-header__user {
  font-size: 0.8125rem;
  color: var(--color-text-muted);
}

@media (width < 60rem) {
  .site-header__full,
  .site-header__clock {
    display: none;
  }
}
</style>
