import { FetchError } from 'ofetch'
import type { FetchResponse } from 'ofetch'
import type { HistoryResponse, LoginRequest, RemoteActionRequest, RemoteActionResponse, SessionUser } from './contract'

/** 차량 현황 한 번 받기. 화면은 서버 렌더링을 위해 Nuxt의 useFetch로 부릅니다. */
export const FLEET_URL = '/api/fleet'
/** 차량 현황 실시간 스트림(SSE) */
export const FLEET_STREAM_URL = `${FLEET_URL}/stream`

/**
 * API 요청 공통 설정. 재시도는 끕니다(ofetch는 GET을 한 번 다시 보내는데, 원격 조치 같은 POST는 확인한 뒤 한 번만 보내야 하고
 * 화면이 실패를 바로 알려야 함). 4xx·5xx는 예외 대신 응답으로 받아 서버의 안내 문구를 오류로 올립니다.
 */
const OPTIONS = { headers: { 'content-type': 'application/json' }, retry: false, ignoreResponseError: true } as const

/** 서버가 오류와 함께 보낸 안내 문구가 있으면 꺼냅니다. */
function errorMessage(data: unknown) {
  if (typeof data !== 'object' || data === null || !('message' in data)) return null
  return typeof data.message === 'string' ? data.message : null
}

/**
 * Nuxt의 $fetch(ofetch)로 보낸 요청의 응답을 풉니다. 세션 쿠키는 같은 주소라 그대로 붙습니다.
 * 실패한 응답은 서버의 안내 문구로, 네트워크 오류는 브라우저가 준 오류 그대로 올립니다.
 */
async function request<T>(send: () => Promise<FetchResponse<T>>): Promise<T> {
  let response
  try {
    response = await send()
  } catch (error) {
    throw error instanceof FetchError && error.cause instanceof Error ? error.cause : error
  }
  if (!response.ok) throw new Error(errorMessage(response._data) ?? `요청이 실패했습니다. (${response.status})`)
  if (response._data === undefined) throw new Error(`응답을 읽지 못했습니다. (${response.status})`)
  return response._data
}

export function sendRemoteAction(vehicleId: string, body: RemoteActionRequest): Promise<RemoteActionResponse> {
  return request(() => $fetch.raw<RemoteActionResponse>(`/api/vehicles/${encodeURIComponent(vehicleId)}/actions`, { ...OPTIONS, method: 'POST', body }))
}

export function login(body: LoginRequest): Promise<{ user: SessionUser }> {
  return request(() => $fetch.raw<{ user: SessionUser }>('/api/auth/login', { ...OPTIONS, method: 'POST', body }))
}

export function logout(): Promise<{ ok: true }> {
  return request(() => $fetch.raw<{ ok: true }>('/api/auth/logout', { ...OPTIONS, method: 'POST' }))
}

export function fetchHistory(vehicleId: string, metric: string, minutes: number, signal?: AbortSignal): Promise<HistoryResponse> {
  const query = new URLSearchParams({ metric, minutes: String(minutes) })
  return request(() => $fetch.raw<HistoryResponse>(`/api/vehicles/${encodeURIComponent(vehicleId)}/history?${query}`, { ...OPTIONS, signal }))
}

export function savePushSubscription(subscription: PushSubscriptionJSON): Promise<{ ok: true }> {
  return request(() => $fetch.raw<{ ok: true }>('/api/push/subscriptions', { ...OPTIONS, method: 'POST', body: subscription }))
}

export function deletePushSubscription(endpoint: string): Promise<{ ok: true }> {
  return request(() => $fetch.raw<{ ok: true }>('/api/push/subscriptions', { ...OPTIONS, method: 'DELETE', body: { endpoint } }))
}

export function sendTestPush(): Promise<{ sent: number }> {
  return request(() => $fetch.raw<{ sent: number }>('/api/push/test', { ...OPTIONS, method: 'POST' }))
}
