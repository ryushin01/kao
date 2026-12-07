// [파일 설명] 3D 장면을 "화면 가까이 왔을 때" 만들어 붙이는 Vue 컴포저블입니다.
// 관제 지도(FleetTracker)와 턴테이블(VehicleShowcase)이 같은 순서를 각자 갖던 것을 모았습니다.
// 순서: 마운트 → 캔버스가 화면 가까이 옴 → WebGL 확인 → 3D 코드 조각(three.js 포함)을 동적 import → 장면 만들기
// three.js는 수백 KB라 첫 화면에 넣지 않고, 필요한 순간에만 받는 것이 핵심입니다.
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { ShallowRef } from 'vue'
import { isWebGLAvailable } from '../canvas'
import { whenNearViewport } from '../scheduling'

/**
 * canvas에 3D 장면을 늦게 만들어 붙입니다. setup 안에서 부릅니다.
 * Module·Scene은 제네릭 타입 매개변수입니다. load가 돌려주는 모듈 모양과 build가 만드는 장면 모양을 부르는 쪽에서 정하므로,
 * 돌려받은 scene에 그 장면의 메서드(setFrame 등)가 그대로 타입으로 붙습니다. Scene은 dispose(정리)만 있으면 됩니다.
 */
export function useLazyScene<Module, Scene extends { dispose: () => void }>(
  // useTemplateRef('canvas')로 얻은 템플릿 참조. 마운트 전에는 null입니다.
  canvas: Readonly<ShallowRef<HTMLCanvasElement | null>>,
  // 3D 코드 조각을 받는 함수. 보통 () => import('../lib/…') 처럼 동적 import를 넘깁니다.
  load: () => Promise<Module>,
  // 받은 모듈로 장면을 만드는 함수
  build: (module: Module, canvas: HTMLCanvasElement) => Scene,
) {
  // WebGL을 쓸 수 있는지(못 쓰면 화면에 안내를 보임)
  const supported = ref(true)
  // 3D 조각을 받지 못했는지. 새 버전을 배포하면 이전 빌드 파일이 사라져, 배포 전에 연 화면은 조각을 못 받습니다(새로 고치면 됨).
  const stale = ref(false)
  // 지금 캔버스를 그려도 되는지. computed는 두 값이 바뀔 때만 다시 계산합니다.
  const drawable = computed(() => supported.value && !stale.value)
  // shallowRef: 값 자체를 바꿀 때만 반응합니다. three.js 장면처럼 큰 객체 안쪽까지 반응형으로 감싸면 느려지고 three.js가 깨질 수 있어 얕게 둡니다.
  const scene = shallowRef<Scene | null>(null)
  // 화면을 떠났는지. 조각을 받는 사이(await)에 떠나면 장면을 만들지 않으려고 둡니다.
  let unmounted = false
  // 화면 가까이 오는지 지켜보기를 멈추는 함수(마운트할 때 실제 함수로 바뀜)
  let stopWatching = () => {}

  // 화면 가까이 왔을 때 한 번 부릅니다.
  async function start(element: HTMLCanvasElement) {
    // WebGL 확인도 컨텍스트를 만드는 일이라 GPU 없는 기기에서는 무겁습니다. 그래서 첫 로딩이 아니라 지금 확인합니다.
    if (!isWebGLAvailable()) {
      supported.value = false
      return
    }
    // let으로 선언만 하고 try 안에서 채웁니다(실패하면 위에서 return).
    let module: Module
    try {
      // 동적 import: 이 순간에 별도 파일(청크)을 받아 옵니다.
      module = await load()
    } catch {
      // 받지 못하면 새로 고침 안내를 보입니다.
      stale.value = true
      return
    }
    // 기다리는 사이 화면을 떠났으면 만들지 않습니다(만들면 정리할 사람이 없어 GPU 자원이 남음).
    if (unmounted) return
    scene.value = build(module, element)
  }

  // 마운트 뒤에야 템플릿 참조에 실제 캔버스 요소가 들어 있습니다.
  onMounted(() => {
    const element = canvas.value
    // 캔버스가 없으면(그릴 수 없는 조건으로 처음부터 그리지 않음) 지원하지 않는 것으로 둡니다.
    if (!element) {
      supported.value = false
      return
    }
    // whenNearViewport: 화면 300px 근처에 오면 한 번 부르고 지켜보기를 멈춥니다. void는 돌려받은 Promise를 일부러 기다리지 않는다는 표시입니다.
    stopWatching = whenNearViewport(element, () => void start(element))
  })

  // 화면을 떠날 때: 지켜보기를 멈추고, 만든 장면의 GPU 자원(형상·재질·WebGL 컨텍스트)을 돌려줍니다.
  onBeforeUnmount(() => {
    unmounted = true
    stopWatching()
    scene.value?.dispose()
    scene.value = null
  })

  // 화면 템플릿이 쓰는 값들. scene으로 장면 메서드를 부르고, 나머지로 대체 안내를 고릅니다.
  return { scene, supported, stale, drawable }
}
