// [파일 설명] 캔버스 하나를 "언제 다시 그려야 하는지" 지켜보는 공용 도구입니다.
// 3D 무대(three/stage.ts)와 블랙홀 배경(event-horizon/lib/shader-canvas.ts)이 같은 일을 각자 하던 것을 한곳에 모았습니다.
// 지켜보는 것 네 가지: ① 기기 배율(devicePixelRatio) ② 부모 요소 크기 ③ 캔버스가 화면 안에 있는지 ④ 탭이 보이는지
// 타입만 가져오므로(import type) 빌드 결과에는 frame-loop 코드가 따로 붙지 않습니다.
import type { FrameLoop } from './frame-loop'

/** observeCanvas에 넘기는 값 */
export interface CanvasObserverOptions {
  /** 지켜볼 캔버스 */
  canvas: HTMLCanvasElement
  /** 그리기 반복(frame-loop.ts). 화면 안팎·탭 숨김을 알려 주는 두 메서드만 쓰므로 Pick으로 좁혔습니다. */
  frames: Pick<FrameLoop, 'setInView' | 'setPageVisible'>
  /** 크기·배율이 바뀌었을 때 캔버스 해상도를 다시 맞추는 함수(무대마다 방법이 달라 바깥에서 받음) */
  resize: () => void
}

/** 캔버스를 지켜보기 시작하고, 그만 지켜보는 함수를 돌려줍니다(화면을 떠날 때 부름). */
export function observeCanvas({ canvas, frames, resize }: CanvasObserverOptions): () => void {
  // AbortController 하나에 리스너를 여러 개 걸어 두면 abort() 한 번으로 모두 뗄 수 있습니다.
  // removeEventListener를 짝 맞춰 부르다 하나를 빠뜨리는 실수를 막는 최신 방식입니다.
  const listeners = new AbortController()
  // 배율 감시는 배율이 바뀔 때마다 새 미디어 쿼리로 갈아 끼우므로 컨트롤러를 따로 둡니다.
  let ratioQuery: AbortController | null = null

  // "지금 배율과 같은지" 묻는 미디어 쿼리를 걸어 두면, 배율이 달라지는 순간 change 이벤트가 옵니다.
  // 배율이 다른 모니터로 창을 옮기면 요소 크기는 그대로라 ResizeObserver만으로는 알 수 없어 이렇게 합니다.
  const watchPixelRatio = () => {
    // 앞서 건 쿼리의 리스너는 떼고(abort) 새 컨트롤러로 바꿉니다.
    ratioQuery?.abort()
    ratioQuery = new AbortController()
    // 예: 배율이 2면 "(resolution: 2dppx)". 이 조건이 깨지면(=배율이 바뀌면) change가 옵니다.
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
    query.addEventListener(
      'change',
      () => {
        // 해상도를 다시 맞추고
        resize()
        // 새 배율 기준으로 쿼리를 다시 겁니다(조건이 '지금 배율'이라 한 번 바뀌면 다시 걸어야 함).
        watchPixelRatio()
      },
      // signal을 넘기면 이 컨트롤러를 abort할 때 리스너가 저절로 떨어집니다.
      { signal: ratioQuery.signal },
    )
  }
  // 처음 한 번 걸어 둡니다.
  watchPixelRatio()

  // ResizeObserver: 요소 크기가 바뀔 때마다 콜백을 부르는 브라우저 API. 창 크기·레이아웃 변화를 모두 잡습니다.
  const resizeObserver = new ResizeObserver(resize)
  // 캔버스는 부모 크기에 맞춰 그리므로 부모를 지켜봅니다.
  if (canvas.parentElement) resizeObserver.observe(canvas.parentElement)
  // 첫 크기를 바로 맞춥니다(관찰자의 첫 알림을 기다리면 한 프레임 늦음).
  resize()

  // IntersectionObserver: 요소가 화면(뷰포트) 안에 들어오고 나가는 것을 알려 주는 API.
  // 화면 밖에서는 매 프레임 그리지 않도록 그리기 반복에 알려 GPU·배터리를 아낍니다. 알림이 비어 있으면 '보임'으로 둡니다.
  const intersection = new IntersectionObserver(([entry]) => frames.setInView(entry?.isIntersecting ?? true))
  intersection.observe(canvas)

  // 탭을 숨기거나(다른 탭으로 이동, 창 최소화) 다시 보면 visibilitychange가 옵니다. 숨긴 동안은 그리지 않습니다.
  document.addEventListener('visibilitychange', () => frames.setPageVisible(document.visibilityState !== 'hidden'), { signal: listeners.signal })

  // 정리 함수: 이벤트 리스너를 떼고 관찰자 둘의 관찰을 멈춥니다.
  return () => {
    listeners.abort()
    ratioQuery?.abort()
    resizeObserver.disconnect()
    intersection.disconnect()
  }
}
