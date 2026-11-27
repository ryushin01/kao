/** 사용자가 화면을 쓰기 시작했다는 신호. 이때부터 다른 화면으로 옮기거나 배경을 볼 수 있습니다. */
const INTERACTION_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'wheel'] as const
const IDLE_TIMEOUT_MS = 5000

/** 첫 화면을 다 받은 뒤 사용자가 아무것도 하지 않아도 이만큼 지나면 부릅니다. */
export const FIRST_USE_FALLBACK_MS = 15_000

/**
 * 첫 화면을 다 받은(load) 뒤, 사용자가 화면을 쓰기 시작하거나(포인터·키·터치·휠) fallback 시간이 지나면 한가할 때
 * (requestIdleCallback) task를 한 번 부릅니다. 첫 화면 그리기·측정(Lighthouse)과 겹치지 않게, 무거운 일(큰 파일 받기,
 * WebGL context 만들기)을 미룰 때 씁니다. 돌려준 함수를 부르면 아직 부르지 않은 task를 취소합니다.
 */
export function whenIdleAfterFirstUse(task: () => void, fallback = FIRST_USE_FALLBACK_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let idle: number | undefined
  let started = false
  const stopListening = () => {
    clearTimeout(timer)
    for (const type of INTERACTION_EVENTS) window.removeEventListener(type, run)
  }
  function run() {
    if (started) return
    started = true
    stopListening()
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS })
    else task()
  }
  const schedule = () => {
    timer = setTimeout(run, fallback)
    for (const type of INTERACTION_EVENTS) window.addEventListener(type, run, { once: true, passive: true })
  }
  if (document.readyState === 'complete') schedule()
  else window.addEventListener('load', schedule, { once: true })
  return () => {
    stopListening()
    window.removeEventListener('load', schedule)
    if (idle !== undefined && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle)
  }
}
