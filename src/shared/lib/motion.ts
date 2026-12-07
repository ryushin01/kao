// [파일 설명] 장식용 움직임(블랙홀 배경, 3D 자동 회전, 위치 보간)을 멈추는 전역 상태입니다.
// WCAG 2.2의 '움직임 멈춤'(2.2.2)과 운영체제의 '동작 줄이기' 설정(prefers-reduced-motion)을 지키려고 둡니다.
// 모듈 맨 위에 ref를 두면 이 모듈을 가져가는 모든 컴포넌트가 같은 값을 나눠 씁니다(작은 전역 상태 저장소).
import { readonly, ref } from 'vue'

// 사용자가 고른 값을 기억할 localStorage 키
const STORAGE_KEY = 'kao:motion'
// true면 멈춤. 처음에는 false로 두고, 브라우저에서 initMotionPreference가 실제 값으로 바꿉니다.
const paused = ref(false)
// 한 번만 초기화하려는 깃발
let initialized = false

/** 운영체제의 '동작 줄이기' 설정을 읽고, 사용자가 전에 고른 값이 있으면 그것을 따릅니다. 앱이 마운트될 때 한 번 부릅니다. */
export function initMotionPreference() {
  // 서버 렌더링 중(window 없음)이거나 이미 했으면 건너뜁니다.
  if (initialized || typeof window === 'undefined') return
  initialized = true
  // matchMedia: CSS 미디어 쿼리를 자바스크립트에서 묻는 API. ?.와 ??는 오래된 환경에서 없을 때를 대비합니다.
  paused.value = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  // localStorage는 사생활 보호 모드 등에서 예외를 던질 수 있어 try로 감쌉니다.
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    // 저장된 값이 정확히 두 글자 중 하나일 때만 믿습니다(손상된 값 무시).
    if (saved === 'paused' || saved === 'playing') paused.value = saved === 'paused'
  } catch {
    // 저장소를 쓸 수 없는 환경이면 운영체제 설정만 따릅니다.
  }
}

/** 멈춤 상태와 바꾸는 함수를 돌려줍니다. 헤더의 '움직임' 버튼과 각 3D 화면이 씁니다. */
export function useMotion() {
  // 값을 바꾸고 다음 방문을 위해 기억합니다.
  const setPaused = (value: boolean) => {
    paused.value = value
    try {
      window.localStorage.setItem(STORAGE_KEY, value ? 'paused' : 'playing')
    } catch {
      // 저장하지 못해도 이번 방문 동안은 바뀐 값으로 동작하므로 무시합니다.
    }
  }
  // readonly: 바깥에서 paused.value = …로 직접 바꾸지 못하게 읽기 전용으로 내보냅니다(바꾸기는 setPaused로만).
  return { paused: readonly(paused), setPaused, toggle: () => setPaused(!paused.value) }
}
