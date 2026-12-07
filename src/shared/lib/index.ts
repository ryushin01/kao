// three.js를 쓰는 무대·조명 환경은 `@shared/lib/three`에 있습니다(화면 조각이 three.js를 받지 않게).
export { formatClock, formatNumber, formatPercent, toIsoString } from './format'
export { createFrameLoop, isWebGLAvailable, observeCanvas } from './canvas'
export type { FrameLoop, FrameLoopOptions } from './canvas'
export { initMotionPreference, useMotion } from './motion'
export { createRouteGeo, fromLocal, leanAngle, MAP_CENTER, toLocal, turnRateAt } from './route-geo'
export { FIRST_USE_FALLBACK_MS, whenIdleAfterFirstUse, whenNearViewport } from './scheduling'
export type { RouteGeo, RouteMatch } from './route-geo'
export { attachFonts } from './attach-fonts'
export { useEventListener, useLazyScene, useLockedRequest } from './composables'
export type { LockedRequestOptions } from './composables'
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
