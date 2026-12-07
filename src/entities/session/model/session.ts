// [파일 설명] 로그인 세션(누가 로그인했는지)을 다루는 Vue 컴포저블 모음입니다.
// useState는 Nuxt의 '서버와 브라우저가 나눠 쓰는 상태'입니다. 서버 렌더링 때 채운 값이 HTML에 실려 브라우저로 넘어가므로
// 브라우저가 같은 요청을 다시 보내지 않고, 화면도 서버가 그린 것과 똑같이 시작합니다(하이드레이션 불일치 없음).
import { computed } from 'vue'
import { clearNuxtData, navigateTo, useRequestFetch, useRoute, useState } from '#imports'
import type { SessionResponse, SessionUser } from '@shared/api'
import { forgetPrivatePages } from '@shared/lib'

/** 로그인한 사람과 웹 푸시 공개 키를 돌려줍니다. 서버 렌더링 때 쿠키를 넘겨 받아 브라우저와 같은 값을 씁니다. */
export function useSession() {
  // 'kao-session' 키로 앱 전체가 같은 상태를 씁니다. 처음에는 null(아직 묻지 않음)
  const state = useState<SessionResponse | null>('kao-session', () => null)
  // computed: 원본(state)이 바뀌면 다시 계산되는 읽기 전용 값
  const user = computed<SessionUser | null>(() => state.value?.user ?? null)
  const pushPublicKey = computed(() => state.value?.pushPublicKey ?? null)
  const demoFallback = useDemoFallback()

  // 세션을 서버에 다시 묻습니다. useRequestFetch는 서버 렌더링 중이면 브라우저가 보낸 쿠키를 그대로 붙여 줍니다.
  async function refresh() {
    state.value = await useRequestFetch()<SessionResponse>('/api/auth/session')
    demoFallback.value = state.value.demoFallback
    return state.value
  }

  // 아직 물은 적이 없을 때만 묻습니다(라우트 미들웨어가 화면을 옮길 때마다 부름).
  async function ensure() {
    return state.value ?? (await refresh())
  }

  // 로그인·로그아웃 뒤 서버에 다시 묻지 않고 바로 바꿉니다. 푸시 키·DB 대체 여부는 그대로 둡니다.
  function setUser(next: SessionUser | null) {
    state.value = { user: next, pushPublicKey: state.value?.pushPublicKey ?? null, demoFallback: state.value?.demoFallback ?? false }
  }

  return { user, pushPublicKey, refresh, ensure, setUser }
}

/**
 * 운영 DB가 끊겨 데모 시뮬레이션으로 대신 보여 주는 중인지(화면 위 안내). 세션 응답과 소개 화면 응답이 알려 줍니다.
 * 공개 화면(소개)은 세션을 묻지 않으므로 그 화면이 받은 응답으로 정합니다.
 */
export function useDemoFallback() {
  return useState<boolean>('kao-demo-fallback', () => false)
}

/** 역할별 첫 화면: 관제 요원은 관제 센터, 회원은 자기 탈것 */
export function homePathFor(user: SessionUser) {
  return user.role === 'operator' ? '/fleet' : `/fleet/${user.vehicleIds[0] ?? ''}`
}

/**
 * 화면을 연 채 세션이 끝났을 때(실시간 스트림이 401을 받음) 부를 함수를 돌려줍니다. 이 기기의 관제 데이터를 비우고
 * 로그인 화면으로 보내며, 다시 로그인하면 지금 화면(redirect)으로 돌아옵니다. setup 안에서 부릅니다.
 * useRoute 같은 Nuxt 함수는 setup 안에서만 부를 수 있어, 함수를 미리 만들어 두고 나중에 부르는 모양입니다.
 */
export function useSessionExpiry() {
  const route = useRoute()
  const forgetSession = useForgetSession()
  return () => {
    forgetSession()
    void navigateTo({ path: '/login', query: { redirect: route.fullPath } })
  }
}

/**
 * 로그아웃·세션 만료 때 이 기기에서 이전 사람의 것을 비우는 함수를 돌려줍니다. 다음 사람이 이전 계정의 관제 데이터를 보지 않도록
 * 로그인한 사람, 받아 둔 데이터(clearNuxtData), 이 기기에 저장한 관제 화면(오프라인용)을 지웁니다.
 * 저장본 지우기는 기다리지 않습니다(화면 이동을 늦추지 않게). setup 안에서 부릅니다.
 */
export function useForgetSession() {
  const { setUser } = useSession()
  return () => {
    setUser(null)
    clearNuxtData()
    void forgetPrivatePages().catch(() => {})
  }
}
