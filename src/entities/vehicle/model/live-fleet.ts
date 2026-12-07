// [파일 설명] 관제 화면의 실시간 데이터를 받는 Vue 컴포저블입니다.
// SSE(Server-Sent Events): 서버가 HTTP 연결을 열어 둔 채 'frame' 이벤트를 0.5초마다 밀어 보내는 방식입니다.
// 브라우저의 EventSource API가 받고, 끊기면 스스로 다시 붙습니다. 웹소켓보다 단순하고 서버리스(Workers)에서도 씁니다.
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Ref } from 'vue'
import { FLEET_STREAM_URL, FLEET_URL } from '@shared/api'
import type { FleetFrame, RemoteActionResponse } from '@shared/api'
import { recallLastFrame, rememberLastFrame, useEventListener } from '@shared/lib'

// 연결 상태: 연결 중 → 실시간 → (끊기면) 다시 연결 중
export type StreamStatus = 'connecting' | 'live' | 'reconnecting'

/** useLiveFleet의 선택 값 */
export interface LiveFleetOptions {
  /** 세션이 끝나 401을 받으면 부릅니다(로그인 화면으로 보내기 등). 부른 뒤에는 다시 연결하지 않습니다. */
  onUnauthorized?: () => void
  /**
   * 마지막으로 받은 상태를 이 사람(로그인한 사람 id) 것으로 기기에 저장하고, 화면을 열 때 저장한 상태가 더 새것이면 그것으로
   * 시작합니다(오프라인에서 저장해 둔 화면을 열 때). 로그아웃해 id가 없으면 저장하지 않습니다.
   */
  rememberAs?: () => string | null | undefined
}

/** 현재 프레임 응답을 JSON으로 읽습니다. 읽지 못하면 undefined(예외로 연결 복구를 막지 않음). */
function parseFrame(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** 다시 연결할 때 기다리는 시간(ms): 1·2·4·8·16초, 그 뒤로는 30초마다(지수 백오프: 실패할수록 길게 기다려 서버를 쉬게 함) */
const RETRY_DELAYS = [1000, 2000, 4000, 8000, 16000, 30000]
/** 탭이 이만큼 숨겨져 있으면 스트림을 닫습니다(ms). 다시 보이면 곧바로 이어 받습니다. */
export const HIDDEN_GRACE_MS = 60_000
/** 마지막 상태를 기기에 저장하는 간격(ms). 연결이 끊기는 순간과 화면을 떠날 때는 바로 저장합니다. */
export const REMEMBER_INTERVAL_MS = 10_000

/**
 * 서버가 보낸 첫 프레임(SSR)으로 시작해서, 브라우저에서는 SSE 스트림으로 계속 바꿉니다.
 *
 * EventSource는 네트워크가 끊기면 스스로 다시 붙지만, 서버가 200이 아닌 응답(세션이 끝난 401, 배포·장애의 5xx)을 주면
 * 연결을 영영 닫습니다. 그때는 현재 프레임을 한 번 받아 보고, 401이면 onUnauthorized를 부르고, 아니면 점점 길게 기다리며
 * 다시 연결합니다. 탭이 오래 숨겨져 있으면 스트림을 닫아 전송량·서버 시간을 아끼고, 다시 보이면 곧바로 이어 받습니다
 * (위험 알림은 웹 푸시가 맡습니다).
 */
export function useLiveFleet(initial: Ref<FleetFrame | null | undefined>, { onUnauthorized, rememberAs }: LiveFleetOptions = {}) {
  // 프레임은 통째로 바뀌므로 shallowRef(안쪽까지 반응형으로 감싸지 않아 빠름)
  const frame = shallowRef<FleetFrame | null>(initial.value ?? null)
  const status = ref<StreamStatus>('connecting')
  // 지금 열린 스트림
  let source: EventSource | null = null
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let hiddenTimer: ReturnType<typeof setTimeout> | undefined
  let attempts = 0
  // 화면을 떠났거나 세션이 끝나 더는 연결하지 않음
  let stopped = false
  /** 숨긴 탭이라 일부러 닫아 둔 상태 */
  let paused = false
  let rememberTimer: ReturnType<typeof setTimeout> | undefined

  // 더 새 프레임만 받습니다(저장본·SSR·스트림의 순서가 뒤바뀌어도 시간을 거꾸로 돌리지 않게).
  const accept = (next: FleetFrame) => {
    if (!frame.value || next.at >= frame.value.at) frame.value = next
  }

  // 서버 렌더링 데이터(useFetch)가 다시 오면 반영합니다.
  watch(initial, (value) => {
    if (value) accept(value)
  })

  // 마지막 상태를 이 기기에 저장합니다(오프라인에서 화면을 열 때 씀).
  function remember() {
    clearTimeout(rememberTimer)
    rememberTimer = undefined
    const userId = rememberAs?.()
    if (userId && frame.value) void rememberLastFrame(userId, frame.value).catch(() => {})
  }

  // 10초에 한 번만 저장하도록 타이머가 없을 때만 겁니다.
  function scheduleRemember() {
    if (rememberAs && !rememberTimer) rememberTimer = setTimeout(remember, REMEMBER_INTERVAL_MS)
  }

  function close() {
    source?.close()
    source = null
  }

  // 스트림을 (다시) 엽니다.
  function connect() {
    close()
    if (stopped || paused) return
    const stream = new EventSource(FLEET_STREAM_URL)
    source = stream
    // 서버가 'frame'이라는 이름으로 보낸 이벤트. data는 JSON 글자입니다.
    stream.addEventListener('frame', (event) => {
      try {
        frame.value = JSON.parse((event as MessageEvent<string>).data) as FleetFrame
        // 깨진 메시지는 버리고 다음 프레임을 기다립니다.
      } catch {
        return
      }
      status.value = 'live'
      attempts = 0
      scheduleRemember()
    })
    // 오류: 네트워크가 끊겼거나 서버가 연결을 닫음
    stream.addEventListener('error', () => {
      // 이미 다른 스트림으로 바꿨으면 옛 스트림의 오류는 무시합니다.
      if (source !== stream) return
      status.value = 'reconnecting'
      // CONNECTING이면 EventSource가 스스로 다시 붙습니다. CLOSED면 더는 시도하지 않으므로 직접 다시 엽니다.
      if (stream.readyState === EventSource.CLOSED) {
        close()
        scheduleRecovery()
      }
    })
  }

  // 다음 복구 시도를 예약합니다(기다림은 시도할수록 길어짐).
  function scheduleRecovery() {
    clearTimeout(retryTimer)
    if (stopped || paused) return
    const delay = RETRY_DELAYS[Math.min(attempts, RETRY_DELAYS.length - 1)]!
    attempts += 1
    retryTimer = setTimeout(() => void recover(), delay)
  }

  /** 현재 프레임을 받아 바로 보여 주고 스트림을 다시 엽니다. 401이면 세션이 끝난 것입니다. */
  async function recover() {
    clearTimeout(retryTimer)
    if (stopped || paused) return
    let response
    try {
      // 재시도는 이 함수가 점점 길게 기다리며 직접 하므로 ofetch의 재시도는 끕니다. 401·5xx는 예외 대신 상태로 봅니다.
      response = await $fetch.raw<FleetFrame>(FLEET_URL, {
        headers: { accept: 'application/json' },
        cache: 'no-store',
        retry: false,
        ignoreResponseError: true,
        parseResponse: parseFrame,
      })
      // 네트워크 오류(오프라인 등)면 다시 기다립니다.
    } catch {
      scheduleRecovery()
      return
    }
    // 기다리는 사이 화면을 떠났으면 그만둡니다.
    if (stopped || paused) return
    // 세션이 끝남: 더 연결하지 않고 로그인 화면으로 보내게 합니다.
    if (response.status === 401) {
      stopped = true
      status.value = 'reconnecting'
      onUnauthorized?.()
      return
    }
    if (!response.ok) {
      scheduleRecovery()
      return
    }
    // 프레임을 읽지 못해도 스트림은 다시 엽니다.
    if (response._data) accept(response._data)
    connect()
  }

  // 탭이 숨으면 60초 유예 뒤 스트림을 닫고, 다시 보이면 바로 이어 받습니다.
  function onVisibility() {
    if (stopped) return
    if (document.visibilityState === 'hidden') {
      clearTimeout(hiddenTimer)
      hiddenTimer = setTimeout(() => {
        if (document.visibilityState !== 'hidden') return
        paused = true
        clearTimeout(retryTimer)
        close()
      }, HIDDEN_GRACE_MS)
      return
    }
    clearTimeout(hiddenTimer)
    if (!paused) return
    paused = false
    attempts = 0
    status.value = 'connecting'
    void recover()
  }

  // useEventListener: 마운트할 때 걸고 언마운트할 때 떼는 공용 컴포저블(@shared/lib)
  useEventListener(() => document, 'visibilitychange', onVisibility)
  // 저장을 쓰는 화면이면 연결이 끊기는 순간(offline)과 페이지를 떠나는 순간(pagehide)에 바로 저장합니다.
  if (rememberAs) {
    useEventListener(() => window, 'offline', remember)
    useEventListener(() => window, 'pagehide', remember)
  }

  // 브라우저에서만 연결합니다(서버 렌더링 중에는 EventSource가 없음).
  onMounted(() => {
    connect()
    if (!rememberAs) return
    // 오프라인에서 저장해 둔 화면을 열었다면, 기기에 저장한 마지막 상태가 더 새것일 수 있어 꺼내 봅니다.
    const userId = rememberAs()
    if (userId) {
      void recallLastFrame<FleetFrame>(userId)
        .then((stored) => {
          if (stored) accept(stored)
        })
        .catch(() => {})
    }
  })

  // 화면을 떠날 때: 연결·타이머를 모두 정리합니다.
  onBeforeUnmount(() => {
    stopped = true
    clearTimeout(retryTimer)
    clearTimeout(hiddenTimer)
    close()
    if (!rememberAs) return
    // 다른 화면으로 옮길 때 마지막 상태를 남깁니다(로그아웃이면 로그인한 사람이 없어 남기지 않음).
    remember()
  })

  /** 원격 조치 응답처럼 스트림보다 먼저 받은 차량 상태와 기록을 바로 반영합니다(다음 프레임까지 0.5초를 기다리지 않게). */
  const applyAction = ({ vehicle, entry }: RemoteActionResponse) => {
    if (!frame.value) return
    frame.value = {
      ...frame.value,
      vehicles: frame.value.vehicles.map((item) => (item.id === vehicle.id ? vehicle : item)),
      // 같은 기록이 스트림으로 먼저 왔으면 다시 넣지 않습니다.
      log: frame.value.log.some((item) => item.id === entry.id) ? frame.value.log : [entry, ...frame.value.log],
    }
  }

  return { frame, status, applyAction }
}
