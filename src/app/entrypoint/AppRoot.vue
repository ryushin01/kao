<script setup lang="ts">
// [파일 설명] 앱의 뼈대: 본문 바로가기 링크, 머리글, 연결 상태 안내, 본문(NuxtPage), 바닥글, 화면 이동 로딩.
// 앱 전체에 한 번만 하는 일(동작 줄이기 설정 읽기, 글꼴 조각 붙이기, 오프라인 저장 등록, 화면 이동 뒤 초점 옮기기)도 여기서 합니다.
import { nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { NuxtPage } from '#components'
import { useRoute } from '#imports'
import {
  attachFonts,
  initMotionPreference,
  initOnlineStatus,
  registerOfflineSupport,
  rememberSignedInUser,
  savePageForOffline,
  useOnline,
  whenIdleAfterFirstUse,
} from '@shared/lib'
import { homePathFor, useDemoFallback, useSession } from '@entities/session'
import { RouteLoader } from '@widgets/route-loader'
import { SiteFooter } from '@widgets/site-footer'
import { SiteHeader } from '@widgets/site-header'

// 지금 경로(화면을 옮길 때 초점·저장을 하려고 지켜봄)
const route = useRoute()
// 템플릿의 <main ref="main"> 요소
const main = useTemplateRef('main')
const online = useOnline()
const session = useSession()
// DB 대체 안내는 마운트한 뒤에 보입니다. 소개 화면은 이 글자보다 뒤에 그리는 화면 데이터로 알게 되어, 서버가 그린 글자와 다르지 않게 합니다.
const demoFallback = useDemoFallback()
// 마운트했는지. 서버와 브라우저의 첫 그림을 같게 하려는 흔한 방법입니다.
const mounted = ref(false)
onMounted(() => (mounted.value = true))

// 운영체제의 '동작 줄이기' 설정과 사용자가 고른 값을 읽습니다.
onMounted(initMotionPreference)
// 한글 나머지 글자 조각(화면 글자 파일에 없는 글자, 사용자가 입력한 글자 등)은 첫 화면 뒤 화면을 쓰기 시작하거나 15초 뒤
// 한가할 때 붙입니다. @font-face 수백 개를 더하면 스타일을 다시 계산해 첫 로딩의 주 스레드를 막기 때문입니다.
onMounted(() => {
  whenIdleAfterFirstUse(() => {
    attachFonts('/fonts/kao-sans-rest.css')
    attachFonts('/fonts/orbit-rest.css')
  })
})
// 오프라인 저장: 연 화면과 지도·모델·글꼴을 이 기기에 저장해 연결이 끊겨도 보여 줍니다.
// 개발 서버에서는 등록하지 않습니다(고친 모듈 대신 저장해 둔 옛 파일이 나오지 않게).
onMounted(async () => {
  initOnlineStatus()
  if (import.meta.dev) return
  await registerOfflineSupport()
  // 서비스 워커가 켜진 뒤부터 로그인한 사람과 그 첫 화면을 알립니다(다른 사람이 로그인하면 이전 사람의 저장본을 지우고,
  // 오프라인에서 /fleet을 열면 회원은 자기 탈것 화면으로 이동). immediate: 지금 값으로 한 번 바로 부릅니다.
  watch(
    () => session.user.value,
    (user) => {
      if (user) void rememberSignedInUser(user.id, homePathFor(user))
    },
    { immediate: true },
  )
})

// 화면을 옮기면 새 본문으로 초점을 보내고(화면 낭독기가 이전 화면에 머물지 않게), 새 화면을 오프라인용으로 저장합니다.
watch(
  () => route.path,
  async () => {
    // 새 화면이 DOM에 그려진 뒤에 초점을 옮깁니다. preventScroll: 초점 때문에 스크롤이 튀지 않게
    await nextTick()
    main.value?.focus({ preventScroll: true })
    void savePageForOffline()
  },
)
</script>

<template>
  <!-- 본문 바로가기: 키보드 사용자가 머리글 메뉴를 건너뛰는 첫 링크(WCAG 2.4.1). 초점을 받을 때만 보입니다. -->
  <a class="skip-link" href="#main">본문 바로가기</a>
  <SiteHeader />
  <!-- 알림 영역은 늘 두고 글자만 바꿉니다(처음부터 있어야 화면 낭독기가 바뀐 내용을 읽음). -->
  <p class="offline-notice" role="status">
    <template v-if="!online"> 오프라인입니다. 마지막으로 받은 화면을 보여 드리며, 실시간 위치와 원격 조치는 다시 연결되면 이어집니다. </template>
    <template v-else-if="mounted && demoFallback">
      지금은 관제 DB에 연결할 수 없어 데모 시뮬레이션으로 보여 드립니다. 데모 계정으로 로그인할 수 있으며, 연결되면 원래 기록으로 돌아갑니다.
    </template>
  </p>
  <!-- tabindex="-1": 탭 순서에는 넣지 않고 화면을 옮길 때 스크립트로 초점만 받습니다. -->
  <main id="main" ref="main" tabindex="-1" class="app-main">
    <!-- NuxtPage: 지금 주소에 맞는 화면이 이 자리에 그려집니다. -->
    <NuxtPage />
  </main>
  <SiteFooter />
  <!-- 화면 이동 로딩(Rive 계기판) -->
  <RouteLoader />
</template>

<style scoped>
.skip-link {
  position: fixed;
  top: var(--space-2);
  left: var(--space-2);
  z-index: 100;
  padding: var(--space-3) var(--space-4);
  background: var(--color-crimson);
  color: #fff;
  font-weight: 600;

  /* 평소에는 화면 위로 숨겨 두었다가 */
  transform: translateY(-200%);
}

.skip-link:focus {
  /* 키보드로 초점이 오면 내려와 보입니다. */
  transform: none;
}

.offline-notice {
  position: relative;
  z-index: 2;
  margin: 0;
  padding: var(--space-3) var(--space-6);
  border-bottom: 1px solid var(--color-warning);
  background: var(--color-surface-raised);
  color: var(--color-text);
  font-size: 0.875rem;
  text-align: center;
}

.offline-notice:empty {
  /* 안내가 없으면 띠를 그리지 않습니다. */
  padding: 0;
  border: 0;
}

.app-main {
  position: relative;
  z-index: 1;

  /* 본문은 스크립트로만 초점을 받는 큰 영역이라 외곽선을 그리지 않습니다(조작 요소의 초점 표시는 base.css가 그대로 그림). */
  outline: none;
}
</style>
