// [파일 설명] @shared/lib의 공개 API(Public API)입니다. FSD 규칙상 바깥 층은 이 파일이 내보낸 이름만 가져옵니다.
// three.js를 쓰는 무대·조명 환경은 '@shared/lib/three'로 따로 둡니다. 여기 섞으면 three.js가 필요 없는 화면에도 붙기 때문입니다.
// 숫자·시각·백분율을 한국어 형식으로 바꾸는 함수
export { formatClock, formatNumber, formatPercent, toIsoString } from './format'
// 캔버스 그리기 도구(그리기 반복, 캔버스 감시, WebGL 확인)
export { createFrameLoop, isWebGLAvailable, observeCanvas } from './canvas'
export type { FrameLoop, FrameLoopOptions } from './canvas'
// 장식 움직임 멈춤(동작 줄이기) 전역 상태
export { initMotionPreference, useMotion } from './motion'
// 경로·지도 좌표 계산
export { createRouteGeo, fromLocal, leanAngle, MAP_CENTER, toLocal, turnRateAt } from './route-geo'
// 무거운 일을 언제 시작할지(화면 가까이 왔을 때, 첫 사용 뒤 한가할 때)
export { FIRST_USE_FALLBACK_MS, whenIdleAfterFirstUse, whenNearViewport } from './scheduling'
export type { RouteGeo, RouteMatch } from './route-geo'
// 한글 나머지 글자 조각을 늦게 붙이기
export { attachFonts } from './attach-fonts'
// Vue 컴포저블(이벤트 리스너, 늦게 만드는 3D 장면, 한 번만 보내는 요청)
export { useEventListener, useLazyScene, useLockedRequest } from './composables'
export type { LockedRequestOptions } from './composables'
// 오프라인 저장(서비스 워커)과 연결 상태
export {
  forgetPrivatePages,
  initOnlineStatus,
  isPrivatePagePath,
  OFFLINE_PAGE_CACHE,
  OFFLINE_PRIVATE_CACHE,
  recallLastFrame,
  registerOfflineSupport,
  rememberLastFrame,
  rememberSignedInUser,
  savePageForOffline,
  useOnline,
} from './offline'
