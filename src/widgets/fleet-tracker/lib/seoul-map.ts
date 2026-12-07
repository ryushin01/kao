// [파일 설명] 관제 지도의 서울 도심 바탕(도로·한강·공원·높은 건물). scripts/build-seoul-map.mjs가 OpenStreetMap으로 만든
// public/maps/seoul.json을 웹 워커가 받아 도형(typed array)으로 만들고, 메인 스레드는 그 배열로 메시만 만듭니다.
// 워커를 쓸 수 없으면 같은 계산을 메인 스레드에서 합니다. 지도 데이터 © OpenStreetMap 기여자(ODbL).
// 웹 워커: 메인 스레드(화면 그리기·입력 처리)와 따로 도는 백그라운드 스레드. 무거운 계산을 맡겨 화면이 멈추지 않게 합니다.
// 원격 지도·타일 서버를 쓰지 않고 저장소의 파일만 써서 오프라인에서도 지도가 그려집니다.
import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, Group, LessEqualDepth, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three'
import { buildMapLayers, MAP_FETCH_OPTIONS, RAIL_STYLE, ribbonArrays, ROAD_STYLE } from './map-geometry'
import type { MapBounds, MeshArrays, SeoulMapData, SeoulMapLayers } from './map-geometry'

export const SEOUL_MAP_URL = '/maps/seoul.json'

// 워커가 돌려주는 답: 도형 또는 오류 문장
interface WorkerReply {
  layers?: SeoulMapLayers
  error?: string
}

/** 워커를 띄워 지도 도형을 만들고, 답을 받으면 워커를 끝냅니다. */
function buildInWorker(unit: number) {
  return new Promise<SeoulMapLayers>((resolve, reject) => {
    // new URL(…, import.meta.url): Vite가 워커 파일을 따로 빌드하고 그 주소를 넣어 줍니다. type: 'module'은 import를 쓰는 워커
    const worker = new Worker(new URL('./seoul-map.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', ({ data }: MessageEvent<WorkerReply>) => {
      worker.terminate()
      if (data.layers) resolve(data.layers)
      else reject(new Error(data.error ?? '지도 도형을 만들지 못했습니다.'))
    })
    worker.addEventListener('error', (event) => {
      worker.terminate()
      reject(new Error(event.message))
    })
    // 워커는 페이지 주소를 몰라 절대 주소로 바꿔 보냅니다.
    worker.postMessage({ url: new URL(SEOUL_MAP_URL, window.location.href).href, unit })
  })
}

/** 워커를 쓸 수 없을 때 같은 계산을 메인 스레드에서 합니다. */
async function buildOnMainThread(unit: number) {
  const response = await $fetch.raw<SeoulMapData>(SEOUL_MAP_URL, MAP_FETCH_OPTIONS)
  if (!response.ok || !response._data) throw new Error(`지도 데이터를 받지 못했습니다(${response.status}).`)
  return buildMapLayers(response._data, unit)
}

// 만드는 중이거나 만든 결과(한 번만 만듦)
let request: Promise<SeoulMapLayers | null> | null = null

/**
 * 지도 도형은 한 번만 만들고, 화면을 다시 열 때는 만들어 둔 배열로 메시만 다시 만듭니다.
 * 받지 못하면 null이고, 관제 지도는 바탕 없이 경로만 그립니다. 실패는 기억하지 않아 다음에 지도를 열 때 다시 받습니다.
 * unit은 지도 1단위가 몇 m인지입니다(3D 좌표를 작게 쓰려고 나눔).
 */
export function loadSeoulMap(unit: number) {
  if (!request) {
    // 워커 → 실패하면 메인 스레드 → 그래도 실패하면 null
    const attempt = (typeof Worker === 'function' ? buildInWorker(unit) : Promise.reject(new Error('웹 워커 없음')))
      .catch(() => buildOnMainThread(unit))
      .catch(() => null)
    request = attempt
    // 실패(null)로 끝났으면 기억을 비워 다음에 다시 시도합니다.
    void attempt.then((layers) => {
      if (!layers && request === attempt) request = null
    })
  }
  return request
}

/** typed array 묶음 → three.js 형상. index는 삼각형을 이루는 꼭짓점 번호(같은 점을 여러 삼각형이 나눠 써 메모리를 아낌) */
export function toGeometry({ positions, index, colors }: MeshArrays) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  if (colors) geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.setIndex(new BufferAttribute(index, 1))
  // 보이는지 판단(화면 밖 자르기)에 쓰는 경계 구
  geometry.computeBoundingSphere()
  return geometry
}

/** 선을 따라 폭이 일정한 띠(경로·방향 표시에 씀). 자세한 설명은 map-geometry.ts의 ribbonArrays */
export function ribbon(lines: ReadonlyArray<ArrayLike<number>>, width: number, unit: number, closed = false) {
  return toGeometry(ribbonArrays(lines, width, unit, closed))
}

/** 지면 위 평면 레이어. 모두 같은 높이(0)에 있어 깊이 대신 그리는 순서(renderOrder, 음수라 건물·미니어처보다 먼저)로 겹칩니다. */
export function flatLayer(geometry: BufferGeometry, color: string, order: number, opacity = 1) {
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color, side: DoubleSide, depthTest: false, depthWrite: false, transparent: opacity < 1, opacity }))
  mesh.renderOrder = order
  return mesh
}

/** 건물 불투명도. 앞면만 이만큼 덮어, 건물 뒤의 길과 주행 경로가 희미하게 비쳐 보입니다. */
export const BUILDING_OPACITY = 0.82

/**
 * 공원 → 한강 → 도로(낮은 등급부터) 순서로 깐 바탕 위에 높은 건물을 세웁니다. 지상 철도는 골목·자전거길·진출입로 위,
 * 보조간선 이상의 큰길 아래에 그립니다(대부분 큰길과는 입체로 교차).
 */
export function buildSeoulMap(layers: SeoulMapLayers) {
  const group = new Group()
  group.add(flatLayer(toGeometry(layers.parks), '#0b130d', -40))
  group.add(flatLayer(toGeometry(layers.water), '#0a1420', -39))
  // 도로 종류 → 색 표. ROAD_STYLE의 각 줄은 [종류, 폭, 색]이고 , ,로 가운데 값을 건너뜁니다.
  const colors = new Map(ROAD_STYLE.map(([kind, , color]) => [kind, color]))
  layers.roads.forEach(({ kind, mesh }, i) => group.add(flatLayer(toGeometry(mesh), colors.get(kind) ?? '#353031', -38 + i)))
  const secondary = ROAD_STYLE.findIndex(([kind]) => kind === 'secondary')
  if (layers.rails.index.length) group.add(flatLayer(toGeometry(layers.rails), RAIL_STYLE.color, -38 + secondary - 0.5))
  // 건물은 두 번 그립니다. 먼저 깊이만 써서(불투명 단계, colorWrite: false) 가장 앞의 면을 정하고, 반투명 단계에서 그 면에만 색을 칠합니다.
  // 그래서 건물끼리 겹친 안쪽 면은 보이지 않고, 평면 레이어(길·경로)만 건물 너머로 비칩니다.
  const buildings = toGeometry(layers.buildings)
  const depth = new Mesh(buildings, new MeshBasicMaterial({ colorWrite: false }))
  const faces = new Mesh(
    buildings,
    new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: BUILDING_OPACITY, depthWrite: false, depthFunc: LessEqualDepth }),
  )
  group.add(depth, faces)
  return group
}

/**
 * 지도 끝을 바닥색으로 흐리게 묻는 판. 범위 끝에서 안쪽으로 fade(m)만큼 서서히 진해지고(모서리는 둥글게),
 * 범위 밖은 바닥색입니다. 투명 메시라 불투명한 지도 레이어 뒤에 그려지고, 깊이 검사로 건물은 덮지 않습니다.
 */
export function edgeFade(bounds: MapBounds, fade: number, unit: number, color: string) {
  const margin = fade / 2
  const minX = bounds.minX - margin
  const maxX = bounds.maxX + margin
  const minZ = bounds.minZ - margin
  const maxZ = bounds.maxZ + margin
  const centerX = (bounds.minX + bounds.maxX) / 2
  const centerZ = (bounds.minZ + bounds.maxZ) / 2
  const innerX = (bounds.maxX - bounds.minX) / 2 - fade
  const innerZ = (bounds.maxZ - bounds.minZ) / 2 - fade
  // 128×128 투명도 텍스처를 코드로 만듭니다(이미지 파일 없이).
  const size = 128
  const alpha = new Uint8Array(size * size * 4)
  for (let row = 0; row < size; row += 1) {
    // 판을 눕히면 텍스처 아래쪽(v = 0)이 남쪽(maxZ)입니다.
    const z = maxZ - ((row + 0.5) / size) * (maxZ - minZ)
    for (let column = 0; column < size; column += 1) {
      const x = minX + ((column + 0.5) / size) * (maxX - minX)
      // 안쪽 네모에서 떨어진 거리 ÷ fade = 0~1(모서리는 hypot으로 둥글게)
      const t = Math.min(1, Math.hypot(Math.max(0, Math.abs(x - centerX) - innerX), Math.max(0, Math.abs(z - centerZ) - innerZ)) / fade)
      // alphaMap은 초록 채널을 씁니다. t²(3-2t)는 smoothstep 곡선(부드럽게 시작·끝남)
      alpha[(row * size + column) * 4 + 1] = Math.round(t * t * (3 - 2 * t) * 255)
    }
  }
  // DataTexture: 숫자 배열을 그대로 GPU 텍스처로 올립니다. needsUpdate로 올리라고 알립니다.
  const texture = new DataTexture(alpha, size, size)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  // 지도 단위로 줄이고 눕힌 판
  const geometry = new PlaneGeometry((maxX - minX) / unit, (maxZ - minZ) / unit).rotateX(-Math.PI / 2)
  geometry.translate(centerX / unit, 0, centerZ / unit)
  const material = new MeshBasicMaterial({ color, alphaMap: texture, transparent: true, depthWrite: false })
  const mesh = new Mesh(geometry, material)
  mesh.renderOrder = -30
  return {
    mesh,
    dispose() {
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}
