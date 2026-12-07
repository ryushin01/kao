// [파일 설명] 화면 이동의 로딩 상태 기계(상태와 상태를 바꾸는 규칙)입니다. 화면(Vue)과 떼어 두어 시간을 가짜로 돌려 가며 테스트합니다.
// 단계: idle(쉼) → waiting(시작했지만 아직 숨김) → loading(보임) → finishing(다 받아 마무리 동작) → idle
import { readonly, ref } from 'vue'

/** 이동이 이보다 짧으면 로딩 화면을 띄우지 않습니다(깜빡임 방지). */
export const SHOW_DELAY_MS = 300
/** 다 받은 뒤 마무리 동작(속도 끝까지, 확인 신호)을 보여 주는 시간 */
export const FINISH_MS = 400
/** 진행률을 다시 셈하는 간격 */
const TICK_MS = 100
/** 끝을 모르는 동안 진행률이 다가가는 값. 끝나야 1이 됩니다. */
const PENDING_LIMIT = 0.9
/** 진행률이 PENDING_LIMIT의 약 63%에 닿는 시간(지수 함수의 시간 상수 τ) */
const PENDING_TAU_MS = 1200

export type RouteLoadingPhase = 'idle' | 'waiting' | 'loading' | 'finishing'

/** 선택 값(테스트에서 시간·지연을 바꿈) */
export interface RouteLoadingOptions {
  delay?: number
  finishDuration?: number
  now?: () => number
}

/**
 * 화면 이동의 로딩 상태입니다. start()부터 delay가 지나도 finish()가 오지 않으면 보이고(visible), 진행률(progress)은
 * 끝을 모르는 동안 0.9에 천천히 다가갑니다. finish()가 오면 1이 되어 마무리 동작을 잠깐 보인 뒤 사라집니다.
 * delay 안에 끝난 이동은 아무것도 보이지 않습니다.
 */
export function createRouteLoading(options: RouteLoadingOptions = {}) {
  const delay = options.delay ?? SHOW_DELAY_MS
  const finishDuration = options.finishDuration ?? FINISH_MS
  const now = options.now ?? (() => Date.now())
  const phase = ref<RouteLoadingPhase>('idle')
  const progress = ref(0)
  let startedAt = 0
  let showTimer: ReturnType<typeof setTimeout> | undefined
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let tickTimer: ReturnType<typeof setInterval> | undefined

  // 타이머 셋을 한꺼번에 지웁니다.
  const clearTimers = () => {
    clearTimeout(showTimer)
    clearTimeout(hideTimer)
    clearInterval(tickTimer)
    showTimer = hideTimer = tickTimer = undefined
  }

  // 진행률 = 0.9 × (1 - e^(-경과/τ)): 처음엔 빠르게, 갈수록 천천히 0.9에 다가갑니다.
  const tick = () => {
    const elapsed = Math.max(0, now() - startedAt - delay)
    progress.value = PENDING_LIMIT * (1 - Math.exp(-elapsed / PENDING_TAU_MS))
  }

  /** 화면 이동 시작 */
  function start() {
    // 마무리 중에 다시 이동하면 보이는 채로 이어 갑니다.
    if (phase.value === 'loading' || phase.value === 'waiting') return
    const wasVisible = phase.value === 'finishing'
    clearTimers()
    startedAt = now()
    progress.value = 0
    const show = () => {
      phase.value = 'loading'
      tick()
      tickTimer = setInterval(tick, TICK_MS)
    }
    // 이미 보이던 중이면 지연 없이 바로 보입니다(깜빡이지 않게).
    if (wasVisible) {
      startedAt -= delay
      show()
      return
    }
    phase.value = 'waiting'
    showTimer = setTimeout(show, delay)
  }

  /** 화면 이동 끝 */
  function finish() {
    if (phase.value === 'idle' || phase.value === 'finishing') return
    const wasVisible = phase.value === 'loading'
    clearTimers()
    // 보이기 전에 끝났으면 아무것도 보이지 않고 끝냅니다.
    if (!wasVisible) {
      phase.value = 'idle'
      progress.value = 0
      return
    }
    // 보이던 중이면 진행률을 1로 채우고 마무리 동작 뒤 숨깁니다.
    phase.value = 'finishing'
    progress.value = 1
    hideTimer = setTimeout(() => {
      phase.value = 'idle'
      progress.value = 0
    }, finishDuration)
  }

  /** 정리(컴포넌트를 떠날 때) */
  function dispose() {
    clearTimers()
    phase.value = 'idle'
    progress.value = 0
  }

  // readonly: 바깥에서는 읽기만 하고 바꾸기는 start·finish로만
  return { phase: readonly(phase), progress: readonly(progress), start, finish, dispose }
}

export type RouteLoading = ReturnType<typeof createRouteLoading>
