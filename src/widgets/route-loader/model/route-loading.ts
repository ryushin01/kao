import { readonly, ref } from 'vue'

/** 이동이 이보다 짧으면 로딩 화면을 띄우지 않습니다(깜빡임 방지). */
export const SHOW_DELAY_MS = 300
/** 다 받은 뒤 마무리 동작(속도 끝까지, 확인 신호)을 보여 주는 시간 */
export const FINISH_MS = 400
/** 진행률을 다시 셈하는 간격 */
const TICK_MS = 100
/** 끝을 모르는 동안 진행률이 다가가는 값. 끝나야 1이 됩니다. */
const PENDING_LIMIT = 0.9
/** 진행률이 PENDING_LIMIT의 약 63%에 닿는 시간 */
const PENDING_TAU_MS = 1200

export type RouteLoadingPhase = 'idle' | 'waiting' | 'loading' | 'finishing'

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

  const clearTimers = () => {
    clearTimeout(showTimer)
    clearTimeout(hideTimer)
    clearInterval(tickTimer)
    showTimer = hideTimer = tickTimer = undefined
  }

  const tick = () => {
    const elapsed = Math.max(0, now() - startedAt - delay)
    progress.value = PENDING_LIMIT * (1 - Math.exp(-elapsed / PENDING_TAU_MS))
  }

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
    if (wasVisible) {
      startedAt -= delay
      show()
      return
    }
    phase.value = 'waiting'
    showTimer = setTimeout(show, delay)
  }

  function finish() {
    if (phase.value === 'idle' || phase.value === 'finishing') return
    const wasVisible = phase.value === 'loading'
    clearTimers()
    if (!wasVisible) {
      phase.value = 'idle'
      progress.value = 0
      return
    }
    phase.value = 'finishing'
    progress.value = 1
    hideTimer = setTimeout(() => {
      phase.value = 'idle'
      progress.value = 0
    }, finishDuration)
  }

  function dispose() {
    clearTimers()
    phase.value = 'idle'
    progress.value = 0
  }

  return { phase: readonly(phase), progress: readonly(progress), start, finish, dispose }
}

export type RouteLoading = ReturnType<typeof createRouteLoading>
