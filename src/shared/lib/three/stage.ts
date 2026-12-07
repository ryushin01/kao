// [파일 설명] three.js 무대(렌더러·장면·카메라·그리기 반복)와 GPU 자원 관리 도구입니다.
// three.js 기초 낱말
// - 렌더러(WebGLRenderer): 장면을 캔버스에 그리는 엔진. GPU와 이야기합니다.
// - 장면(Scene): 그릴 물체·조명을 담는 상자. 카메라(Camera): 어디서 어느 방향을 보는지.
// - 메시(Mesh) = 형상(Geometry, 꼭짓점) + 재질(Material, 색·반사). 형상·재질은 GPU 메모리를 써서 다 쓰면 dispose()로 돌려줘야 합니다.
// - 셰이더: GPU에서 도는 작은 프로그램. 재질마다 처음 그릴 때 컴파일되며, 이 컴파일이 화면을 멈추게 하는 주범입니다.
import { ACESFilmicToneMapping, Mesh, PerspectiveCamera, Scene, SRGBColorSpace, Timer, WebGLRenderer, WebGLRenderTarget } from 'three'
import type { Camera, Material, MeshPhysicalMaterial, Object3D } from 'three'
import { createFrameLoop, observeCanvas } from '../canvas'

/** createStage에 넘기는 값 */
export interface StageOptions {
  /** 그릴 캔버스 */
  canvas: HTMLCanvasElement
  /** 카메라 시야각(도), 가까운·먼 면 거리. 이 범위 밖의 물체는 그리지 않습니다. */
  fov?: number
  near?: number
  far?: number
  /** 렌더 해상도 배율 상한. 브라우저 배율이 바뀔 때마다 기기 배율과 비교해 다시 적용합니다(4K 화면에서 GPU가 과로하지 않게). */
  maxPixelRatio?: number
  /** 프레임마다 부릅니다. delta는 지난 프레임부터 흐른 초, elapsed는 시작부터 흐른 초입니다. */
  onFrame?: (delta: number, elapsed: number) => void
}

/** createStage가 돌려주는 무대 */
export interface Stage {
  scene: Scene
  /**
   * scene 위에 겹쳐 그리는 장면. 깊이만 지운 뒤 그리므로 scene의 물체(관제 지도의 건물 등)에 가려지지 않습니다.
   * 비어 있으면 그리지 않습니다.
   */
  overlay: Scene
  camera: PerspectiveCamera
  renderer: WebGLRenderer
  /** true면 매 프레임 그리고, false면 invalidate()를 부를 때만 그립니다. */
  setPlaying: (playing: boolean) => void
  invalidate: () => void
  /**
   * promise가 끝날 때까지 그리지 않습니다. 셰이더를 미리 컴파일하는 동안(precompile) 먼저 그려 버리면
   * 그 자리에서 컴파일이 끝나기를 기다리며 메인 스레드가 멈추므로, 첫 화면을 컴파일 뒤로 미룰 때 씁니다.
   */
  hold: (promise: Promise<unknown>) => void
  dispose: () => void
}

/** 다음 작업(task)으로 넘어가 메인 스레드에 다른 일(입력 처리, 그리기)이 끼어들 틈을 줍니다. setTimeout 0이 그 방법입니다. */
export const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// 물체의 재질을 늘 배열로 돌려줍니다(메시는 재질을 하나 또는 여러 개 가질 수 있음).
const materialsOf = (object: Object3D): Material[] => {
  const material = (object as Mesh).material as Material | Material[] | undefined
  return material ? (Array.isArray(material) ? material : [material]) : []
}

// root 아래 모든 물체 중 실제로 그려지는 것(메시·점·선·스프라이트)만 모읍니다. traverse는 자식까지 모두 도는 three.js 메서드입니다.
function drawablesOf(root: Object3D) {
  const objects: Object3D[] = []
  root.traverse((object) => {
    if ((object as Mesh).isMesh || 'isPoints' in object || 'isLine' in object || 'isSprite' in object) objects.push(object)
  })
  return objects
}

// 투과(유리처럼 뒤가 비치는) 재질이 하나라도 있는지
const hasTransmission = (objects: Object3D[]) =>
  objects.some((object) => materialsOf(object).some((material) => ((material as MeshPhysicalMaterial).transmission ?? 0) > 0))

/** precompile의 선택 값 */
export interface PrecompileOptions {
  /** true를 돌려주면(장면이 닫힘) 남은 컴파일을 그만둡니다. 쉬었다 이어 갈 때마다 확인합니다. */
  cancelled?: () => boolean
  /**
   * 그리기를 멈출 함수(stage.hold). 투과 패스용 컴파일을 기다리는 동안 그리면 이미 장면에 있는 물체의 '현재 셰이더'가
   * 화면용으로 바뀌어, compileAsync가 투과용 셰이더 대신 화면용 셰이더를 보고 일찍 끝납니다. 그래서 그동안만 멈춥니다.
   */
  hold?: (promise: Promise<unknown>) => void
}

/**
 * 물체마다 compileAsync를 걸고(target이 있으면 그 렌더 타깃에 그릴 때의 셰이더로), 8ms마다 메인 스레드에 틈을 줍니다.
 * 그만둬야 하면(cancelled) false를 돌려줍니다.
 */
async function compileEach(
  renderer: WebGLRenderer,
  objects: Object3D[],
  camera: Camera,
  targetScene: Scene,
  target: WebGLRenderTarget | null,
  cancelled: () => boolean,
) {
  // 아직 끝나지 않은 컴파일 Promise들
  const pending: Array<Promise<unknown>> = []
  // 이번 조각(slice)을 시작한 시각. 8ms를 넘기면 쉬어 갑니다(한 프레임 16ms의 절반).
  let sliceStart = performance.now()
  for (const object of objects) {
    if (cancelled()) return false
    // 렌더 타깃은 이 한 번의 컴파일 동안만 걸어 둡니다(틈에 다른 그리기가 끼어들어도 화면에 그리도록).
    const previous = renderer.getRenderTarget()
    if (target) renderer.setRenderTarget(target)
    pending.push(renderer.compileAsync(object, camera, targetScene))
    if (target) renderer.setRenderTarget(previous)
    if (performance.now() - sliceStart > 8) {
      await nextTask()
      sliceStart = performance.now()
    }
  }
  // 모든 컴파일이 끝나기를 기다립니다.
  await Promise.all(pending)
  return !cancelled()
}

/**
 * root 안 물체들의 셰이더를 그리기 전에 미리 컴파일합니다. three.js는 처음 그릴 때 셰이더를 컴파일하고 끝날 때까지 기다려
 * 메인 스레드가 수백 ms 멈추는데, compileAsync는 브라우저가 KHR_parallel_shader_compile을 지원하면 기다리지 않고 완료를
 * 확인합니다. 셰이더 문자열을 만드는 일도 물체마다 몇 ms씩 걸려, 8ms마다 메인 스레드에 틈을 줍니다.
 * targetScene은 물체를 넣을 장면입니다(조명·안개·반사 환경이 셰이더에 들어갑니다). 끝난 뒤에 장면에 넣어야 멈추지 않습니다.
 *
 * 투과(유리) 재질이 있으면 three.js는 불투명 물체를 톤 매핑 없이 선형 색으로 렌더 타깃에 한 번 더 그립니다(투과 패스).
 * 이 셰이더는 compile이 만들지 않으므로, 렌더 타깃을 건 상태로 root와 장면의 물체를 한 번 더 컴파일합니다.
 * 두 단계를 차례로 기다려야 재질마다 두 셰이더가 모두 준비됩니다(compileAsync는 재질의 마지막 셰이더만 확인).
 */
export async function precompile(renderer: WebGLRenderer, root: Object3D, camera: Camera, targetScene: Scene, options: PrecompileOptions = {}) {
  const cancelled = options.cancelled ?? (() => false)
  const objects = drawablesOf(root)
  // 1단계: 화면용 셰이더. 중간에 그만두면 끝냅니다.
  if (!(await compileEach(renderer, objects, camera, targetScene, null, cancelled))) return
  // root가 장면 자체가 아니면 장면에 이미 있던 물체도 투과 패스에 함께 그려지므로 모읍니다.
  const sceneObjects = root === targetScene ? [] : drawablesOf(targetScene)
  // 투과 재질이 없으면 2단계가 필요 없습니다.
  if (!hasTransmission(objects) && !hasTransmission(sceneObjects)) return
  // 1×1 크기면 충분합니다(셰이더만 만들면 되므로).
  const target = new WebGLRenderTarget(1, 1)
  // 2단계: 투과 패스용 셰이더. Set으로 같은 물체를 한 번만 넣습니다.
  const pass = compileEach(renderer, [...new Set([...objects, ...sceneObjects])], camera, targetScene, target, cancelled)
  options.hold?.(pass)
  try {
    await pass
    // 끝나든 실패하든 렌더 타깃을 돌려줍니다.
  } finally {
    target.dispose()
  }
}

// 공유 자원 표시에 쓸 userData 키
const SHARED = 'sharedResource'

/**
 * 캐시해 둔 원본(3D 모델)과 복제본이 함께 쓰는 형상·재질에 표시합니다. 장면 안에서 모델을 바꿀 때는
 * 이 자원을 지우지 않아(다시 고르면 다시 올리고 셰이더도 다시 만들게 되므로), 장면을 닫을 때 정리합니다.
 */
export function markShared(root: Object3D) {
  root.traverse((object) => {
    // instanceof Mesh로 좁히면 아래에서 geometry·material을 타입 단언 없이 씁니다.
    if (!(object instanceof Mesh)) return
    object.geometry.userData[SHARED] = true
    for (const material of materialsOf(object)) material.userData[SHARED] = true
  })
}

/** root 안에서 markShared로 표시한 공유 형상·재질(같은 것은 한 번만). 모델을 바꿔 내릴 때 장면을 닫을 때까지 이것만 들고 있습니다. */
export function sharedResourcesOf(root: Object3D): Array<{ dispose: () => void }> {
  const found = new Set<{ dispose: () => void; userData: Record<string, unknown> }>()
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return
    if (object.geometry.userData[SHARED]) found.add(object.geometry)
    for (const material of materialsOf(object)) if (material.userData[SHARED]) found.add(material)
  })
  return [...found]
}

/**
 * root 안 메시의 형상·재질을 정리합니다. keepShared면 markShared로 표시한 공유 자원은 남깁니다(모델을 바꿔 내릴 때).
 * 장면을 닫을 때는 모두 정리해야 렌더러가 공유 자원에 걸어 둔 dispose 리스너가 풀려 렌더러가 메모리에서 빠집니다.
 * root를 three.js 타입 대신 traverse만 있는 모양으로 받아, 테스트에서 가짜 객체를 넘길 수 있습니다.
 */
export function disposeObject(root: { traverse: (fn: (object: unknown) => void) => void }, { keepShared = false } = {}) {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return
    if (!(keepShared && object.geometry.userData[SHARED])) object.geometry.dispose()
    for (const material of materialsOf(object)) if (!(keepShared && material.userData[SHARED])) material.dispose()
  })
}

/**
 * 캔버스에 three.js 무대를 차립니다. 그리기 반복(frame-loop)과 캔버스 감시(canvas-observer)를 붙여,
 * 화면 밖·숨긴 탭·동작 줄이기에서는 그리지 않게 합니다.
 */
export function createStage({ canvas, fov = 35, near = 0.1, far = 400, maxPixelRatio = 2, onFrame }: StageOptions): Stage {
  // antialias: 계단 현상 줄이기, alpha: 배경 투명(CSS 배경이 보임), high-performance: 노트북에서 외장 GPU를 쓰도록 요청
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  // 색 공간을 sRGB로(모니터가 보여 주는 색 기준), ACES 톤 매핑으로 밝은 반사가 하얗게 날아가지 않게 영화처럼 눌러 줍니다.
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  // 기본 장면과 겹쳐 그리는 장면(이름표 아래 표식 등)
  const scene = new Scene()
  const overlay = new Scene()
  // 화면비(1)는 resize에서 실제 값으로 바꿉니다.
  const camera = new PerspectiveCamera(fov, 1, near, far)
  // Timer: 프레임 사이 시간(delta)을 재는 three.js 도구
  const timer = new Timer()

  // hold로 그리기를 막은 수(0이면 그림)
  let holds = 0
  let disposed = false

  // 한 프레임 그리기
  const draw = () => {
    if (holds > 0 || disposed) return
    timer.update()
    // 탭을 오래 숨겼다 돌아오면 delta가 매우 커서 물체가 순간 이동하므로 0.1초로 자릅니다.
    const delta = Math.min(timer.getDelta(), 0.1)
    onFrame?.(delta, timer.getElapsed())
    renderer.render(scene, camera)
    // 겹쳐 그릴 것이 있으면: 화면은 지우지 않고(autoClear=false) 깊이만 지운 뒤 그 위에 그립니다.
    if (overlay.children.length > 0) {
      renderer.autoClear = false
      renderer.clearDepth()
      renderer.render(overlay, camera)
      renderer.autoClear = true
    }
  }

  // 재생 중이고 화면 안에 있고 탭이 보일 때만 매 프레임 그리고, 그 밖에는 요청할 때만 그립니다(canvas/frame-loop.ts).
  // 화면 밖이거나 탭이 숨겨진 동안의 요청(카메라 컨트롤의 change 등)은 다시 보일 때 한 번 그립니다.
  const frames = createFrameLoop({
    draw,
    onStart: () => timer.update(),
    // 서버 렌더링 같은 document 없는 환경도 견디게 typeof로 먼저 확인합니다.
    pageVisible: typeof document === 'undefined' || document.visibilityState !== 'hidden',
  })
  const invalidate = () => frames.invalidate()

  // 부모 크기와 기기 배율에 맞춰 렌더러·카메라를 다시 맞춥니다.
  const resize = () => {
    const parent = canvas.parentElement
    if (!parent) return
    const width = Math.max(1, parent.clientWidth)
    const height = Math.max(1, parent.clientHeight)
    // 브라우저 배율을 바꾸면 요소 크기도 바뀌어 여기로 들어오므로, 기기 배율을 다시 읽습니다.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio))
    // 세 번째 인자 false: 캔버스의 CSS 크기는 건드리지 않고(CSS가 정함) 그리기 해상도만 바꿉니다.
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    // aspect를 바꾼 뒤에는 투영 행렬을 다시 계산해야 반영됩니다.
    camera.updateProjectionMatrix()
    invalidate()
  }

  // 기기 배율·부모 크기·화면 안팎·탭 숨김을 지켜보기 시작합니다(canvas/canvas-observer.ts).
  const stopObserving = observeCanvas({ canvas, frames, resize })

  // 첫 그리기(또는 반복 시작)
  frames.resume()

  return {
    scene,
    overlay,
    camera,
    renderer,
    setPlaying: (next) => frames.setPlaying(next),
    invalidate,
    // 여러 곳에서 동시에 막을 수 있어 수를 셉니다. 실패한 promise도 막은 것을 풀어야 하므로 catch로 삼킵니다.
    hold(promise) {
      holds += 1
      void promise
        .catch(() => undefined)
        .finally(() => {
          holds -= 1
          // 아직 막은 곳이 남았거나 정리됐으면 그리지 않습니다.
          if (holds > 0 || disposed) return
          frames.resume()
        })
    },
    // 무대 정리: 반복·감시를 멈추고 장면의 GPU 자원과 렌더러를 돌려줍니다.
    dispose() {
      disposed = true
      frames.dispose()
      stopObserving()
      disposeObject(scene)
      disposeObject(overlay)
      timer.dispose()
      renderer.dispose()
      // dispose()만으로는 브라우저가 WebGL 컨텍스트를 바로 돌려주지 않아, 화면을 오가면 컨텍스트 수 한도에 걸립니다.
      renderer.forceContextLoss()
    },
  }
}
