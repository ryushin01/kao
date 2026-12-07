import { computed } from 'vue'
import { clearNuxtData, navigateTo, useRequestFetch, useRoute, useState } from '#imports'
import type { SessionResponse, SessionUser } from '@shared/api'
import { forgetPrivatePages } from '@shared/lib'

/** 로그인한 사람과 웹 푸시 공개 키. 서버 렌더링 때 쿠키를 넘겨 받아 브라우저와 같은 값을 씁니다. */
export function useSession() {
  const state = useState<SessionResponse | null>('kao-session', () => null)
  const user = computed<SessionUser | null>(() => state.value?.user ?? null)
  const pushPublicKey = computed(() => state.value?.pushPublicKey ?? null)
  const demoFallback = useDemoFallback()

  async function refresh() {
    state.value = await useRequestFetch()<SessionResponse>('/api/auth/session')
    demoFallback.value = state.value.demoFallback
    return state.value
  }

  async function ensure() {
    return state.value ?? (await refresh())
  }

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
 * 화면을 연 채 세션이 끝났을 때(실시간 스트림이 401을 받음) 부를 함수를 돌려줍니다. 받아 둔 관제 데이터와 이 기기에 저장한
 * 관제 화면(오프라인용)을 비우고 로그인 화면으로 보내며, 다시 로그인하면 지금 화면으로 돌아옵니다. setup 안에서 부릅니다.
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
 * 로그인한 사람, 받아 둔 데이터, 이 기기에 저장한 관제 화면(오프라인용)을 지웁니다. 저장본 지우기는 기다리지 않습니다. setup 안에서 부릅니다.
 */
export function useForgetSession() {
  const { setUser } = useSession()
  return () => {
    setUser(null)
    clearNuxtData()
    void forgetPrivatePages().catch(() => {})
  }
}
