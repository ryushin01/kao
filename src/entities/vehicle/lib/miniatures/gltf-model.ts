// [파일 설명] 실제 3D 모델(GLB)을 받아 미니어처로 만드는 코드입니다.
// GLTFLoader: three.js의 glTF/GLB 읽기 도구. MeshoptDecoder: meshopt로 압축한 꼭짓점 데이터를 푸는 도구(파일이 몇 배 작아짐).
// 같은 모델을 여러 번 받지 않도록 Promise를 캐시하고, 복제(clone)해서 씁니다.
import { Box3, Group, LoadingManager, MathUtils, Mesh, MeshPhysicalMaterial, Vector3 } from 'three'
import type { Material, MeshStandardMaterial, Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { VehicleModelId } from '@shared/api'
import { markShared } from '@shared/lib/three'
import { CUSTOM_MODELS } from '../../config/custom-models'
import { MODEL_ASSETS } from '../../config/model-assets'
import type { Miniature } from './parts'

// 읽기 도구는 처음 필요할 때 한 번만 만듭니다.
let loader: GLTFLoader | null = null
// full: 턴테이블용 자세한 모델, lite: 관제 지도용 가벼운 모델
export type ModelDetail = 'full' | 'lite'

// '모델:자세함' → 받는 중이거나 받은 결과(Promise). 같은 요청이 동시에 와도 한 번만 받습니다.
const cache = new Map<string, Promise<Group | null>>()

// 실제 모델 파일이 없는 모형의 치수(strida-lt.ts의 직접 만든 모형과 같음). 교체 모델을 이 크기로 맞춥니다.
const HANDMADE_FIT: Partial<Record<VehicleModelId, { length: number; leans: boolean }>> = {
  'strida-lt': { length: 1.14, leans: true },
}

// 모델의 전장·기울기·바퀴 반지름. 교체 모델 설정 → 기본 GLB → 직접 만든 모형 순으로 고릅니다.
function fitInfo(modelId: VehicleModelId) {
  const custom = CUSTOM_MODELS[modelId]
  const asset = MODEL_ASSETS[modelId]
  const handmade = HANDMADE_FIT[modelId]
  const length = custom?.length ?? asset?.length ?? handmade?.length
  if (length === undefined) return null
  return { length, leans: custom?.leans ?? asset?.leans ?? handmade?.leans ?? false, wheelRadii: asset?.wheelRadii ?? [] }
}

function getLoader() {
  if (!loader) {
    // 3D 모델의 meshopt 압축은 웹 워커 두 개에서 풉니다(메인 스레드가 수백 ms씩 멈추지 않게).
    if (typeof Worker !== 'undefined') MeshoptDecoder.useWorkers(2)
    loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  }
  return loader
}

// 받은 장면을 화면에 쓸 수 있게 다듬습니다.
function prepare(scene: Group) {
  // 가벼운 버전은 파일을 줄이려고 노멀(빛 계산용 면 방향)을 지웠으므로 여기서 다시 계산합니다(노멀 없는 교체 모델도 같음).
  scene.traverse((object) => {
    if (object instanceof Mesh && !object.geometry.getAttribute('normal')) object.geometry.computeVertexNormals()
  })
  // 복제본이 함께 쓰는 형상·재질이라, 장면에서 모델을 바꿔 내릴 때는 지우지 않습니다(도장 재질은 복제본마다 새로 만듦).
  markShared(scene)
  return scene
}

/**
 * 아무 glTF 모델을 KAO 기준(+x 앞, +y 위, 바닥 y=0, 가운데 정렬, 긴 수평 축 = 전장)으로 맞춥니다.
 * glTF 기본 앞은 +z라, 긴 축이 z면 90도 돌려 +z를 +x로 보냅니다. rotateY(도)는 그 뒤에 더 돌릴 각도입니다.
 */
export function fitToVehicle(scene: Object3D, length: number, rotateY: number) {
  const fitted = new Group()
  fitted.add(scene)
  scene.updateMatrixWorld(true)
  const raw = new Box3().setFromObject(scene).getSize(new Vector3())
  fitted.rotation.y = (raw.z > raw.x ? Math.PI / 2 : 0) + MathUtils.degToRad(rotateY)
  fitted.updateMatrixWorld(true)
  // 돌린 뒤의 크기로 비율을 정합니다. 비율이 모든 축에 같아 위치는 '가운데 × 비율'만큼 되돌리면 됩니다.
  const box = new Box3().setFromObject(fitted)
  const size = box.getSize(new Vector3())
  const center = box.getCenter(new Vector3())
  const longest = Math.max(size.x, size.z)
  const scale = longest > 0 ? length / longest : 1
  fitted.scale.setScalar(scale)
  fitted.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
  return fitted
}

// custom-models/ 폴더의 교체 모델을 받아 맞춥니다. .gltf가 가리키는 .bin·텍스처는 빌드된 주소로 바꿔 받습니다.
function loadCustom(modelId: VehicleModelId): Promise<Group | null> {
  const custom = CUSTOM_MODELS[modelId]
  const fit = fitInfo(modelId)
  if (!custom || !fit) return Promise.resolve(null)
  const key = `${modelId}:custom`
  let pending = cache.get(key)
  if (!pending) {
    const manager = new LoadingManager()
    // 빌드하면 파일 이름 뒤에 해시가 붙어 .gltf 안의 상대 경로가 맞지 않으므로, 경로 끝이 같은 파일로 바꿉니다(긴 경로 먼저).
    const names = Object.keys(custom.resources).sort((a, b) => b.length - a.length)
    manager.setURLModifier((url) => {
      const path = decodeURIComponent(url.split(/[?#]/)[0] ?? url)
      const name = names.find((candidate) => path === candidate || path.endsWith(`/${candidate}`))
      return name ? (custom.resources[name] ?? url) : url
    })
    pending = new GLTFLoader(manager)
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(custom.url)
      .then((gltf) => prepare(fitToVehicle(gltf.scene, fit.length, custom.rotateY)))
      .catch((error: unknown) => {
        // 망가진 파일은 다시 받아도 같으므로 실패를 기억해 두고, 기본 모델로 대신합니다. 원인은 개발자 도구에 남깁니다.
        console.warn(`[KAO] custom-models/${modelId} 읽기 실패`, error)
        return null
      })
    cache.set(key, pending)
  }
  return pending
}

// 저장소에 든 기본 GLB를 받습니다. 파일이 없거나 받지 못하면 null
function loadBuiltIn(modelId: VehicleModelId, detail: ModelDetail): Promise<Group | null> {
  const asset = MODEL_ASSETS[modelId]
  if (!asset) return Promise.resolve(null)
  const key = `${modelId}:${detail}`
  let pending = cache.get(key)
  if (!pending) {
    pending = getLoader()
      .loadAsync(detail === 'lite' ? asset.liteUrl : asset.url)
      .then((gltf) => prepare(gltf.scene))
      .catch(() => {
        // 받지 못하면 직접 만든 모형을 그대로 씁니다. 다음에 다시 시도할 수 있게 캐시에서 비웁니다.
        cache.delete(key)
        return null
      })
    cache.set(key, pending)
  }
  return pending
}

// 모델 장면을 돌려줍니다. 교체 모델이 있으면 그것을(턴테이블·관제 지도 모두), 없거나 망가졌으면 기본 GLB를 씁니다.
function load(modelId: VehicleModelId, detail: ModelDetail): Promise<Group | null> {
  return loadCustom(modelId).then((scene) => scene ?? loadBuiltIn(modelId, detail))
}

/**
 * 도장 재질만 복제해 색을 바꿉니다. 나머지 재질(유리·고무 등)은 같은 모델끼리 함께 씁니다.
 * 도장 재질은 scripts/build-models.mjs가 userData.kaoPaint로 표시해 둔 것입니다.
 */
function repaint(root: Object3D, paintHex: string) {
  // 같은 원본 재질은 한 번만 복제하려는 표(원본 → 복제본)
  const painted = new Map<Material, Material>()
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return
    // 그림자를 드리웁니다.
    object.castShadow = true
    const swap = (material: Material) => {
      if (!material.userData.kaoPaint) return material
      let copy = painted.get(material)
      if (!copy) {
        // GLB의 재질은 MeshStandardMaterial이라, 노멀 지도·양면 설정을 읽으려고 그 타입으로 봅니다.
        const source = material as MeshStandardMaterial
        // 자동차 도장처럼 투명 코팅(clearcoat)이 있는 물리 기반 재질로 바꿉니다.
        copy = new MeshPhysicalMaterial({
          color: paintHex,
          metalness: 0.6,
          roughness: 0.32,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          normalMap: source.normalMap,
          side: source.side,
        })
        painted.set(material, copy)
      }
      return copy
    }
    // 메시는 재질을 하나 또는 배열로 가질 수 있어 두 경우를 모두 처리합니다.
    object.material = Array.isArray(object.material) ? object.material.map(swap) : swap(object.material)
  })
}

/**
 * 3D 모델 다운로드만 먼저 걸어 둡니다(결과는 기억해 두고 loadModelMiniature가 이어 씁니다).
 * 장면을 만들 때 조명 환경 계산처럼 오래 걸리는 일보다 먼저 불러, 네트워크를 기다리는 시간을 겹칩니다.
 */
export function preloadModel(modelId: VehicleModelId, detail: ModelDetail = 'full') {
  void load(modelId, detail)
}

/**
 * 실제 3D 모델(GLB)로 미니어처를 만듭니다. 모델 파일이 없거나 받지 못하면 null을 돌려줍니다.
 * detail이 'lite'면 관제 지도용 가벼운 버전(.lite.glb)을 씁니다.
 * GLB는 scripts/build-models.mjs가 실제 치수, +x 앞 방향, 바퀴 노드(wheel_N)로 맞춰 둔 것입니다.
 */
export async function loadModelMiniature(modelId: VehicleModelId, paintHex: string, detail: ModelDetail = 'full'): Promise<Miniature | null> {
  const asset = fitInfo(modelId)
  const source = await load(modelId, detail)
  if (!asset || !source) return null

  // 캐시한 원본은 그대로 두고 깊은 복제(true)본에 색을 칠합니다.
  const model = source.clone(true)
  repaint(model, paintHex)
  const root = new Group()
  // 이륜차는 기울기용 중간 노드(leanPivot)를 두어, 바퀴 접지점 기준으로 차체를 눕힙니다.
  const leanPivot = asset.leans ? new Group() : null
  // 앞이 괄호로 시작하는 줄이라 세미콜론을 앞에 붙입니다(세미콜론 없는 코드 스타일에서 앞 줄과 이어 읽히지 않게).
  ;(leanPivot ?? root).add(model)
  if (leanPivot) root.add(leanPivot)

  // 이름이 wheel_0, wheel_1 … 인 노드를 찾아 반지름과 함께 바퀴로 등록합니다.
  const wheels: Miniature['wheels'] = []
  model.traverse((object) => {
    const match = /^wheel_(\d+)$/.exec(object.name)
    if (match) wheels.push({ object, radius: asset.wheelRadii[Number(match[1])] ?? 0.33 })
  })
  return { root, wheels, leanPivot, length: asset.length }
}
