// [파일 설명] 턴테이블 3D 장면: 바닥(그림자 받이)·진홍 고리·조명·카메라 컨트롤 위에 미니어처 한 대를 올려 천천히 돌립니다.
// 이 파일은 three.js를 쓰므로 VehicleShowcase가 화면 가까이 왔을 때만 동적 import로 받습니다.
import {
  AmbientLight,
  Box3,
  CircleGeometry,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  ShadowMaterial,
  SpotLight,
  Vector3,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { VehicleSnapshot } from '@shared/api'
import { applyStudioEnvironment, createStage, disposeObject, nextTask, precompile, sharedResourcesOf } from '@shared/lib/three'
import { createMiniature, loadModelMiniature, preloadModel, rollWheels } from '@entities/vehicle/index.three'
import type { Miniature } from '@entities/vehicle/index.three'
import { frameShowcase } from './framing'

/** createShowcaseScene에 넘기는 값 */
export interface ShowcaseOptions {
  canvas: HTMLCanvasElement
  vehicle: Pick<VehicleSnapshot, 'modelId' | 'paint' | 'speed' | 'metrics'>
  playing: boolean
}

/** 턴테이블 위에 미니어처 한 대를 올려 돌려 봅니다. 조작 메서드(setVehicle·rotateBy·reset·setPlaying·dispose)를 돌려줍니다. */
export function createShowcaseScene({ canvas, vehicle, playing }: ShowcaseOptions) {
  // 조명 환경 계산(GPU)보다 먼저 3D 모델 다운로드를 걸어 둡니다(기다리는 시간을 겹침).
  preloadModel(vehicle.modelId)
  let speed = vehicle.speed
  // 이륜차의 기울기(°, 지표 lean)
  let lean = 0
  let miniature: Miniature | null = null
  // 지금 올린 모델 id(같은 모델이면 다시 만들지 않음)
  let currentModel = ''
  let disposed = false

  // 무대(렌더러·장면·카메라·그리기 반복). 프레임마다 update를 부릅니다.
  const stage = createStage({ canvas, fov: 30, far: 100, onFrame: (delta) => update(delta) })
  const { scene, camera, renderer } = stage
  // 그림자를 켭니다(스포트라이트가 바닥에 그림자를 드리움).
  renderer.shadowMap.enabled = true
  // 반사 환경(조명 환경 계산)은 아래 prepare()에서 따로 만듭니다.
  let disposeEnvironment = () => {}

  // OrbitControls: 마우스·터치로 대상 주위를 돌려 보는 three.js 카메라 조작 도구
  const controls = new OrbitControls(camera, canvas)
  // 감속(놓아도 부드럽게 멈춤), 이동 끔, 자동 회전 속도, 위아래 각도 제한(바닥 아래로 못 가게)
  controls.enableDamping = true
  controls.enablePan = false
  controls.autoRotateSpeed = 1.4
  controls.minPolarAngle = Math.PI * 0.15
  controls.maxPolarAngle = Math.PI * 0.49
  // 카메라가 움직이면 한 번 다시 그립니다(멈춘 상태에서도 반응).
  controls.addEventListener('change', () => stage.invalidate())

  // 조명: 은은한 전체 빛 + 위에서 비추는 주광(그림자) + 뒤에서 붉게 비추는 테두리 빛
  scene.add(new AmbientLight('#ffffff', 0.25))
  const key = new SpotLight('#ffffff', 60, 30, Math.PI / 5, 0.5)
  key.position.set(3, 7, 4)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  scene.add(key)
  const rim = new DirectionalLight('#ff3020', 1.8)
  rim.position.set(-6, 3, -5)
  scene.add(rim)

  // 턴테이블: 그림자 받이 + 어두운 판 + 진홍 고리. 원판은 기본이 세로라 x축으로 눕힙니다.
  const floor = new Mesh(new CircleGeometry(4, 64), new ShadowMaterial({ opacity: 0.55 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  const plate = new Mesh(new CircleGeometry(3.2, 96), new MeshStandardMaterial({ color: '#0a0606', roughness: 0.85, metalness: 0.1 }))
  plate.rotation.x = -Math.PI / 2
  // 판끼리 겹쳐 깜빡이지(z-fighting) 않게 높이를 살짝 다르게 둡니다.
  plate.position.y = -0.005
  scene.add(plate)
  const ring = new Mesh(new RingGeometry(3.2, 3.26, 128), new MeshBasicMaterial({ color: '#8b0000' }))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.002
  scene.add(ring)

  /** 미니어처 길이에 맞춰 카메라·턴테이블 크기를 다시 잡습니다. */
  function frameCamera(length: number) {
    // 미니어처와 턴테이블이 모두 화면에 들어오도록 경계 상자로 자리를 정합니다(framing.ts).
    const bounds = new Box3()
    if (miniature) bounds.setFromObject(miniature.root)
    const { target, position, distance, turntable } = frameShowcase(bounds.getCenter(new Vector3()), bounds.getSize(new Vector3()), length, camera.fov)
    controls.target.copy(target)
    camera.position.copy(position)
    // 가까이·멀리 갈 수 있는 거리 제한
    controls.minDistance = distance * 0.45
    controls.maxDistance = distance * 2
    // 턴테이블을 탈것 크기에 맞춰 키웁니다(원래 반지름 3.2m 기준 배율).
    plate.scale.setScalar(turntable / 3.2)
    ring.scale.setScalar(turntable / 3.2)
    floor.scale.setScalar(turntable / 3.2)
    controls.update()
  }

  /**
   * 바꿔 내린 모델이 쓰던, 캐시 원본과 함께 쓰는 형상·재질. 장면을 닫을 때 정리합니다(다시 고르면 그대로 씀).
   * 모델 트리 전체가 아니라 공유 자원만 들고 있어, 분류를 여러 번 바꿔도 모델 수(최대 일곱) 넘게 쌓이지 않습니다.
   */
  const retiredShared = new Set<{ dispose: () => void }>()

  /** 미니어처를 바꿔 올립니다. */
  function mount(next: Miniature) {
    if (miniature) {
      scene.remove(miniature.root)
      for (const resource of sharedResourcesOf(miniature.root)) retiredShared.add(resource)
      // 이 장면이 만든 자원(도장 재질, 직접 만든 모형)은 지금 지웁니다.
      disposeObject(miniature.root, { keepShared: true })
    }
    miniature = next
    miniature.root.traverse((object) => {
      if (object instanceof Mesh) object.castShadow = true
    })
    scene.add(miniature.root)
    frameCamera(miniature.length)
    stage.invalidate()
  }

  /** 준비(prepare)가 끝나기 전에 받은 마지막 탈것. 끝나면 이 탈것으로 미니어처를 올립니다. */
  let latest = vehicle
  let prepared = false

  /** 탈것이 바뀌었을 때(속도·기울기는 바로, 모델이 바뀌면 미니어처를 바꿔 올림) */
  function setVehicle(next: ShowcaseOptions['vehicle']) {
    latest = next
    if (!prepared) return
    speed = next.speed
    lean = next.metrics.find((metric) => metric.key === 'lean')?.value ?? 0
    if (next.modelId !== currentModel) {
      const modelId = next.modelId
      currentModel = modelId
      // 직접 만든 모형을 먼저 보여 주고, 실제 3D 모델을 다 받으면 바꿉니다.
      mount(createMiniature(modelId, next.paint.hex))
      // 셰이더를 미리 컴파일한 뒤 바꿔 끼워, 바꾸는 순간 컴파일을 기다리며 멈추지 않게 합니다.
      void loadModelMiniature(modelId, next.paint.hex).then(async (model) => {
        // 기다리는 사이 장면이 닫혔거나 다른 모델을 골랐으면 버립니다.
        if (disposed || !model || currentModel !== modelId) return
        // 미리 컴파일하지 못해도 바꿔 끼웁니다(그러면 처음 그릴 때 컴파일합니다).
        await precompile(renderer, model.root, camera, scene, { cancelled: () => disposed, hold: stage.hold }).catch(() => undefined)
        if (!disposed && currentModel === modelId) mount(model)
      })
    }
    stage.invalidate()
  }

  /** 프레임마다: 바퀴를 굴리고 이륜차를 기울이고 카메라 감속을 진행합니다. */
  function update(delta: number) {
    if (miniature && playing) {
      // 실제 속도로 굴리면 너무 빨라 보여 초속 6m에서 자르고 35%로 늦춥니다.
      rollWheels(miniature, Math.min(speed / 3.6, 6) * delta * 0.35)
      if (miniature.leanPivot) {
        // 기울기도 실제의 35%만 보여 주고, 목표 각도로 부드럽게 다가갑니다.
        const goal = ((Math.min(lean, 50) * Math.PI) / 180) * 0.35
        miniature.leanPivot.rotation.x += (goal - miniature.leanPivot.rotation.x) * Math.min(1, delta * 2)
      }
    }
    controls.update(delta)
  }

  /** 키보드 버튼용: 카메라를 대상 둘레로 radians만큼 돌립니다(y축 기준). */
  const rotateBy = (radians: number) => {
    const offset = camera.position.clone().sub(controls.target)
    offset.applyAxisAngle(new Vector3(0, 1, 0), radians)
    camera.position.copy(controls.target).add(offset)
    controls.update()
    stage.invalidate()
  }

  /**
   * 무거운 준비(반사 환경 계산, 직접 만든 미니어처)를 작업을 나눠 하고, 장면의 셰이더를 막지 않게 미리 컴파일한 뒤
   * 첫 화면을 그립니다(한 작업에 몰거나 처음 그릴 때 컴파일하면 메인 스레드가 오래 멈춥니다).
   */
  async function prepare() {
    await nextTask()
    if (disposed) return
    disposeEnvironment = applyStudioEnvironment(renderer, scene, 0.7)
    await nextTask()
    if (disposed) return
    prepared = true
    setVehicle(latest)
    await precompile(renderer, scene, camera, scene, { cancelled: () => disposed })
  }
  // 준비가 끝날 때까지 그리지 않습니다(stage.hold).
  stage.hold(prepare())
  controls.autoRotate = playing
  stage.setPlaying(playing)

  return {
    setVehicle,
    rotateBy,
    reset() {
      if (miniature) frameCamera(miniature.length)
      stage.invalidate()
    },
    setPlaying(next: boolean) {
      playing = next
      controls.autoRotate = next
      stage.setPlaying(next)
    },
    dispose() {
      disposed = true
      controls.dispose()
      disposeEnvironment()
      // 바꿔 내린 모델의 공유 자원도 정리해야 이 렌더러가 걸어 둔 dispose 리스너가 풀려 메모리에서 빠집니다.
      for (const resource of retiredShared) resource.dispose()
      retiredShared.clear()
      stage.dispose()
    },
  }
}

// 장면 조작 메서드들의 타입(돌려주는 객체 모양 그대로)
export type ShowcaseScene = ReturnType<typeof createShowcaseScene>
