// [파일 설명] 무거운 일을 "첫 화면을 다 받고, 사용자가 쓰기 시작한 뒤 한가할 때"로 미루는 도구입니다.
// 첫 화면의 그리기·측정(Lighthouse 성능 점수)과 겹치지 않게, 큰 파일 받기나 WebGL 컨텍스트 만들기를 뒤로 보냅니다.
// 사용자가 화면을 쓰기 시작했다는 신호로 볼 이벤트들. as const는 배열을 읽기 전용 튜플(정확한 글자 타입)로 만듭니다.
const INTERACTION_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'wheel'] as const
// requestIdleCallback이 최대 이만큼(ms)만 기다리게 합니다(계속 바쁘면 그래도 부름).
const IDLE_TIMEOUT_MS = 5000

/** 첫 화면을 다 받은 뒤 사용자가 아무것도 하지 않아도 이만큼(15초) 지나면 부릅니다. */
export const FIRST_USE_FALLBACK_MS = 15_000

/**
 * 첫 화면을 다 받은(load) 뒤, 사용자가 화면을 쓰기 시작하거나(포인터·키·터치·휠) fallback 시간이 지나면
 * 브라우저가 한가할 때(requestIdleCallback) task를 한 번 부릅니다. 돌려준 함수를 부르면 아직 부르지 않은 task를 취소합니다.
 */
export function whenIdleAfterFirstUse(task: () => void, fallback = FIRST_USE_FALLBACK_MS): () => void {
  // fallback 타이머 번호
  let timer: ReturnType<typeof setTimeout> | undefined
  // requestIdleCallback 예약 번호(취소할 때 씀)
  let idle: number | undefined
  // 여러 신호가 거의 동시에 와도 한 번만 실행하려는 깃발
  let started = false
  // load·상호작용 리스너를 한꺼번에 떼려고 컨트롤러 하나에 겁니다.
  const listeners = new AbortController()
  const stopListening = () => {
    clearTimeout(timer)
    listeners.abort()
  }
  // function 선언은 끌어올려져(hoisting) 위의 schedule보다 먼저 정의된 것처럼 쓸 수 있습니다.
  function run() {
    if (started) return
    started = true
    // 이제 신호는 더 필요 없으니 타이머·리스너를 정리합니다.
    stopListening()
    // 브라우저가 지원하면 한가할 때, 아니면(옛 Safari 등) 바로 부릅니다.
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS })
    else task()
  }
  // load 뒤에 부릅니다: fallback 타이머를 걸고, 상호작용 이벤트 중 먼저 오는 것에 반응합니다.
  const schedule = () => {
    timer = setTimeout(run, fallback)
    // once: 한 번 불리면 저절로 떨어짐, passive: 스크롤을 막지 않겠다는 약속(스크롤 성능), signal: 한꺼번에 떼기
    for (const type of INTERACTION_EVENTS) window.addEventListener(type, run, { once: true, passive: true, signal: listeners.signal })
  }
  // 이미 load가 끝났으면(늦게 마운트된 컴포넌트) 바로, 아니면 load를 기다립니다.
  if (document.readyState === 'complete') schedule()
  else window.addEventListener('load', schedule, { once: true, signal: listeners.signal })
  // 취소 함수: 아직 실행 전이면 모두 멈추고, 한가할 때 예약해 둔 것도 취소합니다.
  return () => {
    stopListening()
    if (idle !== undefined && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle)
  }
}
