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

export interface ShowcaseOptions {
  canvas: HTMLCanvasElement
  vehicle: Pick<VehicleSnapshot, 'modelId' | 'paint' | 'speed' | 'metrics'>
  playing: boolean
}

/** 턴테이블 위에 미니어처 한 대를 올려 돌려 봅니다. */
export function createShowcaseScene({ canvas, vehicle, playing }: ShowcaseOptions) {
  // 조명 환경 계산(GPU)보다 먼저 3D 모델 다운로드를 걸어 둡니다.
  preloadModel(vehicle.modelId)
  let speed = vehicle.speed
  let lean = 0
  let miniature: Miniature | null = null
  let currentModel = ''
  let disposed = false

  const stage = createStage({ canvas, fov: 30, far: 100, onFrame: (delta) => update(delta) })
  const { scene, camera, renderer } = stage
  renderer.shadowMap.enabled = true
  // 반사 환경(조명 환경 계산)은 아래 prepare()에서 따로 만듭니다.
  let disposeEnvironment = () => {}

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.enablePan = false
  controls.autoRotateSpeed = 1.4
  controls.minPolarAngle = Math.PI * 0.15
  controls.maxPolarAngle = Math.PI * 0.49
  controls.addEventListener('change', () => stage.invalidate())

  scene.add(new AmbientLight('#ffffff', 0.25))
  const key = new SpotLight('#ffffff', 60, 30, Math.PI / 5, 0.5)
  key.position.set(3, 7, 4)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  scene.add(key)
  const rim = new DirectionalLight('#ff3020', 1.8)
  rim.position.set(-6, 3, -5)
  scene.add(rim)

  // 턴테이블: 그림자 받이 + 진홍 고리
  const floor = new Mesh(new CircleGeometry(4, 64), new ShadowMaterial({ opacity: 0.55 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  const plate = new Mesh(new CircleGeometry(3.2, 96), new MeshStandardMaterial({ color: '#0a0606', roughness: 0.85, metalness: 0.1 }))
  plate.rotation.x = -Math.PI / 2
  plate.position.y = -0.005
  scene.add(plate)
  const ring = new Mesh(new RingGeometry(3.2, 3.26, 128), new MeshBasicMaterial({ color: '#8b0000' }))
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.002
  scene.add(ring)

  function frameCamera(length: number) {
    // 미니어처와 턴테이블이 모두 화면에 들어오도록 경계 상자로 자리를 정합니다.
    const bounds = new Box3()
    if (miniature) bounds.setFromObject(miniature.root)
    const { target, position, distance, turntable } = frameShowcase(bounds.getCenter(new Vector3()), bounds.getSize(new Vector3()), length, camera.fov)
    controls.target.copy(target)
    camera.position.copy(position)
    controls.minDistance = distance * 0.45
    controls.maxDistance = distance * 2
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
        if (disposed || !model || currentModel !== modelId) return
        // 미리 컴파일하지 못해도 바꿔 끼웁니다(그러면 처음 그릴 때 컴파일합니다).
        await precompile(renderer, model.root, camera, scene, { cancelled: () => disposed, hold: stage.hold }).catch(() => undefined)
        if (!disposed && currentModel === modelId) mount(model)
      })
    }
    stage.invalidate()
  }

  function update(delta: number) {
    if (miniature && playing) {
      rollWheels(miniature, Math.min(speed / 3.6, 6) * delta * 0.35)
      if (miniature.leanPivot) {
        const goal = ((Math.min(lean, 50) * Math.PI) / 180) * 0.35
        miniature.leanPivot.rotation.x += (goal - miniature.leanPivot.rotation.x) * Math.min(1, delta * 2)
      }
    }
    controls.update(delta)
  }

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

export type ShowcaseScene = ReturnType<typeof createShowcaseScene>
