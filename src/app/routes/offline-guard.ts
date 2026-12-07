// [파일 설명] 오프라인 화면 이동 규칙(라우트 미들웨어).
// 오프라인에서 다른 화면으로 옮기면 앱 안에서 옮기지 않고 그 주소를 새로 엽니다. 앱 안에서 옮기면 화면 데이터를 받지 못해
// 오류 화면이 되지만, 새로 열면 서비스 워커가 이 기기에 저장한 화면을, 없으면 오프라인 안내 화면을 줍니다.
// 서비스 워커가 이 화면을 맡고 있을 때만 그렇게 합니다(없으면 브라우저의 연결 오류 화면이 되므로).
import { abortNavigation, defineNuxtRouteMiddleware, useNuxtApp } from '#imports'

export default defineNuxtRouteMiddleware((to, from) => {
  // 서버 렌더링 중이거나, 서버 HTML을 이어받는(하이드레이션) 첫 화면에서는 하지 않습니다.
  if (import.meta.server || useNuxtApp().isHydrating) return undefined
  // 온라인이거나, 같은 화면 안의 이동(#해시 등)이거나, 서비스 워커가 없으면 평소대로 옮깁니다.
  if (navigator.onLine || to.path === from.path || !navigator.serviceWorker?.controller) return undefined
  // 주소를 새로 열고(전체 요청) 앱 안의 이동은 취소합니다.
  window.location.assign(to.fullPath)
  return abortNavigation()
})
