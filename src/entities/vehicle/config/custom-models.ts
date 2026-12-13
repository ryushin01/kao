// [파일 설명] 저장소 맨 위 custom-models/ 폴더에 넣은 glTF(.glb·.gltf) 모델을 찾아, 모델 id별 교체 모델로 묶습니다.
// 목록을 손으로 적지 않아도 개발 서버·빌드가 폴더를 훑어 알아서 넣습니다(Vite import.meta.glob). 사용법은 docs/MODELS.md에 있습니다.
import type { VehicleModelId } from '@shared/api'
import { MODEL_PROFILES } from './models'

/** 교체 모델 하나 */
export interface CustomModel {
  /** .glb 또는 .gltf 파일 주소 */
  url: string
  /** .gltf가 가리키는 파일(.bin·텍스처)의 폴더 안 경로 → 빌드된 주소 */
  resources: Record<string, string>
  /** 자동 방향 맞춤 뒤 y축(위)으로 더 돌릴 각도(도). 앞뒤가 바뀌어 보이면 180 */
  rotateY: number
  /** 맞출 전장(m). 없으면 기본 모델의 전장을 씁니다. */
  length?: number
  /** 굽은 길에서 차체를 기울이는지(이륜차). 없으면 기본 모델을 따릅니다. */
  leans?: boolean
}

const FOLDER = 'custom-models/'
const MODEL_FILE = /\.(?:glb|gltf)$/i

// 화면 제원 표(MODEL_PROFILES)의 키가 곧 모델 id 목록입니다.
function isModelId(id: string): id is VehicleModelId {
  return Object.hasOwn(MODEL_PROFILES, id)
}

// 글로브 키('../../../../custom-models/a/b.gltf')에서 폴더 안 경로('a/b.gltf')만 남깁니다.
function relativePath(key: string) {
  const at = key.lastIndexOf(FOLDER)
  return at < 0 ? null : key.slice(at + FOLDER.length)
}

// <id>.json 값 중 올바른 것만 고릅니다(잘못된 값은 조용히 버리고 기본값을 씀).
function readSettings(value: unknown): Pick<CustomModel, 'rotateY' | 'length' | 'leans'> {
  const settings: Pick<CustomModel, 'rotateY' | 'length' | 'leans'> = { rotateY: 0 }
  if (typeof value !== 'object' || value === null) return settings
  if ('rotateY' in value && typeof value.rotateY === 'number' && Number.isFinite(value.rotateY)) settings.rotateY = value.rotateY
  if ('length' in value && typeof value.length === 'number' && value.length > 0) settings.length = value.length
  if ('leans' in value && typeof value.leans === 'boolean') settings.leans = value.leans
  return settings
}

/**
 * 폴더의 파일 목록(경로 → 빌드된 주소)과 설정 파일(경로 → JSON 값)을 모델 id별 교체 모델로 묶습니다.
 * - custom-models/<id>.glb 또는 <id>.gltf: 파일 하나짜리 모델
 * - custom-models/<id>/<아무 이름>.gltf(.glb): .bin·텍스처가 따로 있는 모델. 같은 폴더 파일을 함께 씁니다.
 * 둘 다 있으면 폴더 바로 아래 파일이 먼저입니다. 모델 id가 아닌 이름은 무시합니다.
 */
export function resolveCustomModels(files: Record<string, unknown>, settings: Record<string, unknown>): Partial<Record<VehicleModelId, CustomModel>> {
  const models: Partial<Record<VehicleModelId, CustomModel>> = {}
  const settingsById = new Map<string, unknown>()
  for (const [key, value] of Object.entries(settings)) {
    const path = relativePath(key)
    if (path && !path.includes('/')) settingsById.set(path.replace(/\.json$/i, ''), value)
  }
  // 정렬해 두면 폴더에 모델 파일이 여럿일 때도 늘 같은 파일을 고릅니다.
  const paths = new Map<string, string>()
  for (const [key, url] of Object.entries(files)) {
    const path = relativePath(key)
    if (path && typeof url === 'string') paths.set(path, url)
  }
  // 정렬해 두면 폴더에 모델 파일이 여럿일 때도 늘 같은 파일을 고르고, 바로 아래 파일('a.glb')이 하위 폴더('a/…')보다 먼저 옵니다.
  const sorted = [...paths.keys()].sort((a, b) => Number(a.includes('/')) - Number(b.includes('/')) || a.localeCompare(b))
  for (const path of sorted) {
    if (!MODEL_FILE.test(path)) continue
    const slash = path.indexOf('/')
    const id = slash < 0 ? path.replace(MODEL_FILE, '') : path.slice(0, slash)
    if (!isModelId(id) || models[id]) continue
    // .gltf 안의 상대 경로(예: scene.bin, textures/a.png)로 찾을 수 있게, 같은 곳의 다른 파일을 모읍니다.
    const prefix = slash < 0 ? '' : `${id}/`
    const resources: Record<string, string> = {}
    for (const [other, url] of paths) {
      const inside = other.startsWith(prefix) && other !== path && (slash >= 0 || !other.includes('/'))
      if (inside && !MODEL_FILE.test(other)) resources[other.slice(prefix.length)] = url
    }
    models[id] = { url: paths.get(path) ?? '', resources, ...readSettings(settingsById.get(id)) }
  }
  return models
}

// 폴더의 모델·.bin·텍스처를 빌드 결과물로 넣고 주소를 받습니다(eager: 목록이 첫 화면에 필요해 바로 읽음, 파일 내용은 주소만).
const files = import.meta.glob('../../../../custom-models/**/*.{glb,gltf,bin,png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' })
// <id>.json 설정은 내용을 그대로 읽습니다.
const settings = import.meta.glob('../../../../custom-models/*.json', { eager: true, import: 'default' })

/** custom-models/ 폴더에서 찾은 교체 모델(없는 모델은 undefined) */
export const CUSTOM_MODELS = resolveCustomModels(files, settings)
