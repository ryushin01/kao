// [파일 설명] 화면이 서버 API를 부르는 함수 모음입니다.
// $fetch는 Nuxt가 주는 요청 함수(ofetch)로, JSON을 자동으로 주고받습니다. .raw를 쓰면 본문만이 아니라 상태 코드까지 받습니다.
import { FetchError } from 'ofetch'
import type { FetchResponse } from 'ofetch'
import type { HistoryResponse, LoginRequest, RemoteActionRequest, RemoteActionResponse, SessionUser } from './contract'

/** 관제 현황 한 번 받기. 화면은 서버 렌더링을 위해 Nuxt의 useFetch로 부릅니다. */
export const FLEET_URL = '/api/fleet'
/** 관제 현황 실시간 스트림(SSE: 서버가 연결을 열어 둔 채 계속 보내는 방식) */
export const FLEET_STREAM_URL = `${FLEET_URL}/stream`

/**
 * API 요청 공통 설정. 재시도는 끕니다(ofetch는 GET을 한 번 다시 보내는데, 원격 조치 같은 POST는 확인한 뒤 한 번만 보내야 하고
 * 화면이 실패를 바로 알려야 함). 4xx·5xx는 예외 대신 응답으로 받아 서버의 안내 문구를 오류로 올립니다.
 * as const: 객체를 읽기 전용 리터럴 타입으로 고정해, 펼쳐 쓰는 곳에서 값이 바뀌지 않게 합니다.
 */
const OPTIONS = { headers: { 'content-type': 'application/json' }, retry: false, ignoreResponseError: true } as const

/** 서버가 오류와 함께 보낸 안내 문구가 있으면 꺼냅니다. data는 모르는 값(unknown)이라 typeof·in으로 차례로 좁혀 안전하게 읽습니다. */
function errorMessage(data: unknown) {
  if (typeof data !== 'object' || data === null || !('message' in data)) return null
  return typeof data.message === 'string' ? data.message : null
}

/**
 * Nuxt의 $fetch(ofetch)로 보낸 요청의 응답을 풉니다. 세션 쿠키는 같은 주소라 그대로 붙습니다.
 * 실패한 응답은 서버의 안내 문구로, 네트워크 오류는 브라우저가 준 오류 그대로 올립니다.
 * send를 함수로 받는 까닭: 여기서 부르는 순간에 요청을 보내고 그 예외를 이 함수의 try가 잡게 하려는 것입니다.
 */
async function request<T>(send: () => Promise<FetchResponse<T>>): Promise<T> {
  let response
  try {
    response = await send()
  } catch (error) {
    // ofetch가 감싼 오류(FetchError)라면 그 안의 원래 오류(오프라인 등)를 꺼내 올립니다.
    throw error instanceof FetchError && error.cause instanceof Error ? error.cause : error
  }
  if (!response.ok) throw new Error(errorMessage(response._data) ?? `요청이 실패했습니다. (${response.status})`)
  if (response._data === undefined) throw new Error(`응답을 읽지 못했습니다. (${response.status})`)
  return response._data
}

/** 원격 조치 명령 보내기. 주소에 넣는 id는 encodeURIComponent로 특수 문자를 안전하게 바꿉니다. */
export function sendRemoteAction(vehicleId: string, body: RemoteActionRequest): Promise<RemoteActionResponse> {
  return request(() => $fetch.raw<RemoteActionResponse>(`/api/vehicles/${encodeURIComponent(vehicleId)}/actions`, { ...OPTIONS, method: 'POST', body }))
}

/** 로그인 */
export function login(body: LoginRequest): Promise<{ user: SessionUser }> {
  return request(() => $fetch.raw<{ user: SessionUser }>('/api/auth/login', { ...OPTIONS, method: 'POST', body }))
}

/** 로그아웃(이 세션만 끝냄) */
export function logout(): Promise<{ ok: true }> {
  return request(() => $fetch.raw<{ ok: true }>('/api/auth/logout', { ...OPTIONS, method: 'POST' }))
}

/** 지표 이력 받기. signal을 넘기면 그 AbortController를 abort할 때 요청이 취소됩니다(고른 지표가 바뀐 경우 등). */
export function fetchHistory(vehicleId: string, metric: string, minutes: number, signal?: AbortSignal): Promise<HistoryResponse> {
  // URLSearchParams가 쿼리 문자열(?metric=…&minutes=…)을 알맞게 인코딩해 줍니다.
  const query = new URLSearchParams({ metric, minutes: String(minutes) })
  return request(() => $fetch.raw<HistoryResponse>(`/api/vehicles/${encodeURIComponent(vehicleId)}/history?${query}`, { ...OPTIONS, signal }))
}

/** 웹 푸시 구독을 서버에 저장 */
export function savePushSubscription(subscription: PushSubscriptionJSON): Promise<{ ok: true }> {
  return request(() => $fetch.raw<{ ok: true }>('/api/push/subscriptions', { ...OPTIONS, method: 'POST', body: subscription }))
}

/** 웹 푸시 구독을 서버에서 지움(DELETE도 본문을 보냄) */
export function deletePushSubscription(endpoint: string): Promise<{ ok: true }> {
  return request(() => $fetch.raw<{ ok: true }>('/api/push/subscriptions', { ...OPTIONS, method: 'DELETE', body: { endpoint } }))
}

/** 나에게 시험 알림 보내기. sent는 보낸 구독 수입니다. */
export function sendTestPush(): Promise<{ sent: number }> {
  return request(() => $fetch.raw<{ sent: number }>('/api/push/test', { ...OPTIONS, method: 'POST' }))
}
