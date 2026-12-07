/**
 * 요소가 화면 가까이(rootMargin 안) 들어오면 callback을 한 번 부르고 관찰을 멈춥니다.
 * 3D 장면처럼 무거운 것을 화면에 보일 때가 되어서야 만들 때 씁니다. IntersectionObserver가 없으면 바로 부릅니다.
 * 돌려준 함수를 부르면(예: 화면을 떠날 때) 아직 부르지 않은 callback을 취소합니다.
 * rootMargin '300px 0px'는 화면 위아래로 300px 넓힌 영역을 '화면 안'으로 본다는 뜻입니다(스크롤해 닿기 조금 전에 미리 시작).
 */
export function whenNearViewport(element: Element, callback: () => void, rootMargin = '300px 0px'): () => void {
  // 아주 오래된 브라우저나 테스트 환경처럼 API가 없으면 기다리지 않고 바로 부릅니다.
  if (typeof IntersectionObserver === 'undefined') {
    callback()
    return () => {}
  }
  // 관찰자는 요소가 기준 영역과 겹치기 시작하거나 벗어날 때 entries(변화 목록)를 넘겨 부릅니다.
  const observer = new IntersectionObserver(
    (entries) => {
      // 들어온 것이 하나도 없으면(벗어난 알림) 무시합니다.
      if (!entries.some((entry) => entry.isIntersecting)) return
      // 한 번만 부르면 되므로 먼저 관찰을 멈추고 부릅니다.
      observer.disconnect()
      callback()
    },
    { rootMargin },
  )
  observer.observe(element)
  return () => observer.disconnect()
}
