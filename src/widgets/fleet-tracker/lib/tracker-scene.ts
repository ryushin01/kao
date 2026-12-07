// [파일 설명] 서울 도심 3D 관제 지도 장면. OpenStreetMap 도로·한강·높은 건물 사이를 미니어처가 실제 경로를 따라 달립니다.
// 장면 좌표 1은 실제 200m이고, 미니어처는 멀리서도 보이도록 카메라 거리에 맞춰 화면 크기를 일정하게 둡니다.
// 미니어처·상태 고리·주행 꼬리는 지도 위에 겹쳐 그리는 장면(stage.overlay)에 두어 건물에 가려지지 않습니다.
// 이 파일은 three.js를 쓰므로 FleetTracker가 화면 가까이 왔을 때만 동적 import로 받습니다.
// 위치는 서버가 0.5초마다 주지만, 그 사이에는 속도로 앞을 내다봐(dead reckoning) 매 프레임 부드럽게 움직이고 차이는 천천히 메웁니다.
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Fog,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Vector2,
  Vector3,
} from 'three'
import type { Object3D, PerspectiveCamera } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { FleetFrame, HealthState, VehicleSnapshot } from '@shared/api'
import { ROUTES, findRoute } from '@shared/config'
import { createRouteGeo, leanAngle, toLocal, turnRateAt } from '@shared/lib'
import type { RouteGeo } from '@shared/lib'
import { applyStudioEnvironment, createStage, disposeObject, nextTask, precompile } from '@shared/lib/three'
import { createMiniature, loadModelMiniature, preloadModel, rollWheels } from '@entities/vehicle/index.three'
import type { Miniature } from '@entities/vehicle/index.three'
import { MAP_PLACES } from '../config/places'
import type { LabelSize, ProjectedPoint } from './label-layout'
import { buildSeoulMap, edgeFade, flatLayer, loadSeoulMap, ribbon } from './seoul-map'

// 상태 고리 색(정상·경고·위험)
const HEALTH_COLORS: Record<HealthState, string> = {
  nominal: '#d8d2cc',
  warning: '#f5b544',
  critical: '#ff3b2b',
}

/** 주행 꼬리 색: 상태 색을 밝게 해 붉은 경로 위에서도 보이게 합니다. */
const TRAIL_COLORS: Record<HealthState, string> = {
  nominal: '#f2ece6',
  warning: '#ffd58a',
  critical: '#ffb2a8',
}

/** 경로 색: 평소, 따라가는 탈것의 경로(강조), 다른 탈것을 따라갈 때 나머지 경로(흐리게) */
const ROUTE_STYLE = {
  normal: { band: '#4a0a07', line: '#ff4a36', arrows: '#ffb3a6' },
  focus: { band: '#5e0d09', line: '#ff4a36', arrows: '#ffe0da' },
  dim: { band: '#2b1311', line: '#6a2820', arrows: '#6a2820' },
} as const
/** 진행 방향 화살표(V자) 간격·길이·폭·선 굵기(m) */
const ARROW = { spacing: 220, length: 22, width: 34, stroke: 8 } as const
/** 바닥(지도 밖 지면)과 지도 끝을 묻는 색 */
const GROUND_COLOR = '#060404'
/** 지도 끝에서 바닥색으로 흐려지는 너비(m) */
const EDGE_FADE = 3000
/** 주행 꼬리의 점 수. 꼬리는 미니어처 뒤끝부터 미니어처 길이 × 속도(km/h) / 20(최대 3배)만큼입니다. */
const TRAIL_SAMPLES = 24
// 꼬리의 가장 진한 불투명도
const TRAIL_MAX_ALPHA = 0.7

/** 장면 좌표 1이 나타내는 실제 거리(m) */
const METERS_PER_UNIT = 200
// 위도·경도 → 장면 좌표(Vector3, 지면 y = 0)
const toScene = (lat: number, lng: number) => {
  const { x, z } = toLocal(lat, lng)
  return new Vector3(x / METERS_PER_UNIT, 0, z / METERS_PER_UNIT)
}

/** 미니어처 길이 비율(세단 기준 1). 화면 크기는 카메라 거리로 정합니다. */
const MINIATURE_LENGTH = { sedan: 1, supercar: 1, superbike: 0.72, bicycle: 0.6, ev: 1, suv: 1, mpv: 1 } as const
/** 이륜차가 지도 위 굽은 길에서 눕는 최대 각도(°). 급한 굽이에서는 속도를 줄인다고 봅니다. */
const MAX_LEAN = { superbike: 35, bicycle: 20 } as const
/** 세단 미니어처가 화면 높이에서 차지하는 비율. 가까이 따라갈수록(카메라 거리 8 미만) 키워 주행이 잘 보이게 합니다. */
const MINIATURE_SCREEN = 0.075
// 카메라 세로 시야각(도)과 그 반의 tan(원근 계산에 자주 씀)
const FOV = 38
const TAN_HALF_FOV = Math.tan(((FOV / 2) * Math.PI) / 180)
// 카메라 거리 1당 미니어처 크기 배율: 화면 높이의 7.5%가 되게, 가까울수록 최대 1.9배
const screenScale = (distance: number) => 2 * TAN_HALF_FOV * MINIATURE_SCREEN * (1 + 0.9 * Math.min(1, Math.max(0, (8 - distance) / 7)))

/** 모든 경로를 감싸는 네모(장면 좌표). (() => {…})()는 한 번 계산해 값만 남기는 즉시 실행 함수입니다. */
const routeBounds = (() => {
  const points = ROUTES.flatMap((route) => route.path.map(([lat, lng]) => toScene(lat, lng)))
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
})()
// 전체 보기의 바라보는 점(경로 가운데에서 조금 남쪽)
const OVERVIEW_TARGET = new Vector3((routeBounds.minX + routeBounds.maxX) / 2, 0, (routeBounds.minZ + routeBounds.maxZ) / 2 + 3.5)
/** 전체 보기 방향: 남쪽 위에서 비스듬히(약 51°) 내려다봅니다. */
const OVERVIEW_DIRECTION = new Vector3(0, 41, 33).normalize()
const OVERVIEW_PITCH = Math.atan2(41, 33)
/** 따라가기 카메라 위치(탈것 기준). 약 45° 위에서 내려다봐 높은 건물에 덜 가립니다. */
const FOLLOW_OFFSET = new Vector3(-1, 1.65, 1.35)

/** 화면 비율에 맞춰 모든 경로가 다 들어오는 카메라 거리(세로 화면이면 더 멀리) */
function overviewDistance(aspect: number) {
  const margin = 2.5
  const byWidth = ((routeBounds.maxX - routeBounds.minX) / 2 + margin) / (TAN_HALF_FOV * aspect * 0.92)
  const byDepth = (((routeBounds.maxZ - routeBounds.minZ) * Math.sin(OVERVIEW_PITCH)) / 2 + margin) / (TAN_HALF_FOV * 0.92)
  return Math.max(byWidth, byDepth)
}

/** 지도 위 탈것 하나(미니어처와 그 상태) */
interface Marker {
  id: string
  routeId: string
  geo: RouteGeo
  lengthKm: number
  holder: Group
  miniature: Miniature
  ring: Mesh<RingGeometry, MeshBasicMaterial>
  /** 지나온 길에 남는 꼬리(지도 좌표 그대로, holder 밖) */
  trail: Mesh<BufferGeometry, MeshBasicMaterial>
  /** 미니어처 길이 비율(MINIATURE_LENGTH) */
  bodyLength: number
  /** 화면에 그린 경로 위치(shown)와 서버가 준 목표 위치(target), 둘 다 0~1 */
  shown: number
  target: number
  /** 실차 GPS 위치는 실제 속도로, 시뮬레이션 위치는 FleetFrame.timeScale배로 내다봅니다. */
  gps: boolean
  /** 지도 위치에서의 속도(km/h). 내다보기·바퀴·기울기·꼬리에 씁니다(실제 위치의 속도와 다를 수 있음). */
  speed: number
  /** 이륜차가 눕는 최대 각도(°). 사륜차는 0 */
  maxLean: number
  health: HealthState
  /** 실차 GPS가 경로 밖이면 실제 위치에 그립니다(경로 위치 대신). */
  offRoute: boolean
  /** 최근 GPS 위치(지도 좌표 m, 오래된 것부터) */
  gpsTrail: Array<{ x: number; z: number }>
  /** 경로 밖일 때 화면에 그리는 위치(m). 새 GPS 위치로 부드럽게 옮겨 갑니다. */
  gpsShown: { x: number; z: number } | null
}

/** createTrackerScene에 넘기는 값 */
export interface TrackerSceneOptions {
  canvas: HTMLCanvasElement
  frame: FleetFrame
  playing: boolean
  /** 매 프레임 탈것과 지명의 화면 좌표와 캔버스 크기(px)를 한꺼번에 알려 줍니다(이름표를 서로 겹치지 않게 놓는 데 씀). */
  onProject: (points: ProjectedPoint[], view: LabelSize) => void
  /** 지도에서 탈것을 눌렀을 때(그 탈것 따라가기) */
  onPick: (id: string) => void
}

// 경로 계산기는 경로마다 한 번만 만듭니다(모듈 전역 캐시).
const geos = new Map<string, RouteGeo>()
function geoFor(routeId: string) {
  let geo = geos.get(routeId)
  if (!geo) {
    geo = createRouteGeo(findRoute(routeId))
    geos.set(routeId, geo)
  }
  return geo
}

/** 경로를 따라 ARROW.spacing마다 진행 방향(경로 점 순서)을 가리키는 V자 선들 */
function arrowLines(geo: RouteGeo) {
  const count = Math.max(1, Math.round(geo.length / ARROW.spacing))
  const lines: number[][] = []
  for (let i = 0; i < count; i += 1) {
    const u = (i + 0.5) / count
    const p = geo.pointAt(u)
    const d = geo.directionAt(u)
    // 화살표 꼬리 쪽 가운데와, 진행 방향에 수직인 옆 방향
    const back = { x: p.x - (d.x * ARROW.length) / 2, z: p.z - (d.z * ARROW.length) / 2 }
    const side = { x: (-d.z * ARROW.width) / 2, z: (d.x * ARROW.width) / 2 }
    lines.push([back.x + side.x, back.z + side.z, p.x + (d.x * ARROW.length) / 2, p.z + (d.z * ARROW.length) / 2, back.x - side.x, back.z - side.z])
  }
  return lines
}

/** 주행 꼬리 메시: 점마다 양옆 꼭짓점 두 개, 색은 상태 색(재질) × 꼭짓점 투명도 */
function createTrail() {
  const geometry = new BufferGeometry()
  const positions = new BufferAttribute(new Float32Array(TRAIL_SAMPLES * 2 * 3), 3)
  // DynamicDrawUsage: 매 프레임 바꾸는 버퍼라고 GPU에 알려 줍니다.
  positions.setUsage(DynamicDrawUsage)
  const colors = new Float32Array(TRAIL_SAMPLES * 2 * 4).fill(1)
  const index: number[] = []
  for (let i = 0; i < TRAIL_SAMPLES; i += 1) {
    // 꼬리 끝(0)은 투명하고 탈것 쪽으로 갈수록 진해집니다.
    const alpha = TRAIL_MAX_ALPHA * (i / (TRAIL_SAMPLES - 1)) ** 1.6
    colors[i * 8 + 3] = alpha
    colors[i * 8 + 7] = alpha
    if (i < TRAIL_SAMPLES - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  }
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', new BufferAttribute(colors, 4))
  geometry.setIndex(index)
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }))
  // 매 프레임 모양이 바뀌어 화면 밖 판정(경계 구)을 쓰지 않습니다.
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return mesh
}

/** 관제 지도 장면을 만듭니다. setFrame·setFollow·setPlaying·dispose를 돌려줍니다. */
export function createTrackerScene({ canvas, frame, playing, onProject, onPick }: TrackerSceneOptions) {
  // 조명 환경 계산(GPU)보다 먼저 지도 데이터(워커에서 도형까지 만듦)와 지도용 3D 모델 다운로드를 걸어 둡니다.
  const mapRequest = loadSeoulMap(METERS_PER_UNIT)
  for (const vehicle of frame.vehicles) preloadModel(vehicle.modelId, 'lite')
  let disposed = false
  let timeScale = frame.timeScale
  // 따라가는 탈것 id(null이면 전체 보기)
  let followId: string | null = null
  const markers = new Map<string, Marker>()
  // 계산에 다시 쓰는 벡터(프레임마다 새로 만들지 않아 가비지 컬렉션을 줄임)
  const projected = new Vector3()
  const previousTarget = new Vector3()
  // 지명 이름표 자리
  const places = MAP_PLACES.map((place) => ({ id: `place:${place.id}`, position: toScene(place.lat, place.lng) }))

  const stage = createStage({
    canvas,
    fov: FOV,
    near: 0.05,
    far: 400,
    onFrame: (delta) => update(delta),
  })
  const { scene, overlay, camera, renderer } = stage
  // 지도 레이어와 건물은 조명 없이 칠한 색(MeshBasicMaterial)이라, 조명과 반사 환경은 미니어처가 있는 overlay에만 둡니다.
  // 반사 환경(조명 환경 계산)은 아래 prepare()에서 따로 만듭니다.
  let disposeEnvironment = () => {}
  // 멀리 있는 곳은 어둠에 묻습니다(거리는 전체 보기에 맞춰 정함). 지도 끝은 edgeFade가 따로 흐립니다.
  const fog = new Fog('#050303', 55, 120)
  scene.fog = fog
  overlay.fog = fog

  // 카메라 조작: 감속, 가장 가까운 거리, 지면 아래로 내려가지 않는 각도
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.minDistance = 0.8
  controls.maxPolarAngle = Math.PI * 0.46
  controls.addEventListener('change', () => stage.invalidate())
  // 사용자가 시점을 움직이기 전까지는 화면 크기가 바뀌면 전체 보기를 다시 맞춥니다(-1이면 사용자가 움직임).
  let fittedAspect = 0
  controls.addEventListener('start', () => {
    fittedAspect = -1
  })

  /** 모든 경로가 보이는 전체 보기로 카메라를 옮깁니다. */
  function showOverview() {
    const distance = overviewDistance(camera.aspect)
    controls.target.copy(OVERVIEW_TARGET)
    camera.position.copy(OVERVIEW_TARGET).addScaledVector(OVERVIEW_DIRECTION, distance)
    controls.maxDistance = Math.max(80, distance * 1.4)
    fog.near = distance * 1.15
    fog.far = distance * 2.3
    fittedAspect = camera.aspect
    controls.update()
  }
  showOverview()

  overlay.add(new AmbientLight('#ffffff', 0.35))
  // 건물 벽 색(map-geometry의 SUN_DIRECTION·RIM_DIRECTION)도 이 두 조명 방향에 맞춰 칠합니다.
  const sun = new DirectionalLight('#ffffff', 1.6)
  sun.position.set(-12, 30, 18)
  overlay.add(sun)
  const rim = new DirectionalLight('#ff4030', 1.1)
  rim.position.set(20, 8, -25)
  overlay.add(rim)

  // 바닥: 지도 데이터를 받기 전에도 경로와 미니어처가 놓일 어두운 지면
  const ground = flatLayer(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2), GROUND_COLOR, -50)
  ground.position.copy(OVERVIEW_TARGET)
  scene.add(ground)

  // 서울 도로·한강·공원·높은 건물(OpenStreetMap). 받는 동안에는 경로만 보이고, 셰이더를 미리 컴파일한 뒤 넣습니다.
  let seoul: Group | null = null
  let fade: ReturnType<typeof edgeFade> | null = null
  void mapRequest.then(async (layers) => {
    if (disposed || !layers) return
    const map = buildSeoulMap(layers)
    const edge = edgeFade(layers.bounds, EDGE_FADE, METERS_PER_UNIT, GROUND_COLOR)
    map.add(edge.mesh)
    // 미리 컴파일하지 못해도 넣습니다(그러면 처음 그릴 때 컴파일합니다).
    await precompile(renderer, map, camera, scene, { cancelled: () => disposed, hold: stage.hold }).catch(() => undefined)
    // 기다리는 사이 장면이 닫혔으면 만든 것을 바로 정리합니다.
    if (disposed) {
      disposeObject(map)
      edge.dispose()
      return
    }
    seoul = map
    fade = edge
    scene.add(map)
    stage.invalidate()
  })

  // 경로: 어두운 진홍 띠 + 밝은 중앙선 + 진행 방향 V자(도로 위에 겹쳐 그림). 겹치는 이음매가 얼룩지지 않게 모두 불투명합니다.
  const routeLayers = new Group()
  // 경로마다 세 메시. keyof (typeof ROUTE_STYLE)['normal']은 'band' | 'line' | 'arrows'입니다.
  const routeMeshes = new Map<string, Record<keyof (typeof ROUTE_STYLE)['normal'], Mesh<BufferGeometry, MeshBasicMaterial>>>()
  for (const route of ROUTES) {
    const line = route.path.flatMap(([lat, lng]) => {
      const { x, z } = toLocal(lat, lng)
      return [x, z]
    })
    const meshes = {
      band: flatLayer(ribbon([line], 70, METERS_PER_UNIT, true), ROUTE_STYLE.normal.band, -20),
      line: flatLayer(ribbon([line], 16, METERS_PER_UNIT, true), ROUTE_STYLE.normal.line, -19),
      arrows: flatLayer(ribbon(arrowLines(geoFor(route.id)), ARROW.stroke, METERS_PER_UNIT), ROUTE_STYLE.normal.arrows, -18),
    }
    routeLayers.add(meshes.band, meshes.line, meshes.arrows)
    routeMeshes.set(route.id, meshes)
  }
  scene.add(routeLayers)

  /** 따라가는 탈것의 경로를 밝히고 나머지는 흐리게 합니다(null이면 모두 평소대로). 강조한 경로는 다른 경로 위에 그립니다. */
  function emphasize(routeId: string | null) {
    for (const [id, meshes] of routeMeshes) {
      const style = routeId === null ? ROUTE_STYLE.normal : id === routeId ? ROUTE_STYLE.focus : ROUTE_STYLE.dim
      const lift = id === routeId ? 3 : 0
      meshes.band.material.color.set(style.band)
      meshes.line.material.color.set(style.line)
      meshes.arrows.material.color.set(style.arrows)
      meshes.band.renderOrder = -20 + lift
      meshes.line.renderOrder = -19 + lift
      meshes.arrows.renderOrder = -18 + lift
    }
  }

  /** 탈것 하나를 지도에 올립니다(직접 만든 모형 → 실제 모델을 받으면 바꿔 끼움). */
  function addMarker(vehicle: VehicleSnapshot) {
    const size = MINIATURE_LENGTH[vehicle.kind]
    const miniature = createMiniature(vehicle.modelId, vehicle.paint.hex)
    // 실제 치수의 모형을 비율 크기로 줄입니다(화면 크기는 프레임마다 카메라 거리로 다시 정함).
    miniature.root.scale.setScalar(size / miniature.length)
    const holder = new Group()
    holder.add(miniature.root)
    // 누른 물체에서 위로 올라가며 이 표시를 찾아 어느 탈것인지 압니다.
    holder.userData.vehicleId = vehicle.id
    // 바닥의 상태 고리(색으로 상태, 위험이면 깜박임)
    const ring = new Mesh(
      new RingGeometry(size * 0.62, size * 0.7, 48),
      new MeshBasicMaterial({ color: HEALTH_COLORS[vehicle.health], transparent: true, opacity: 0.9 }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.02
    holder.add(ring)
    const trail = createTrail()
    trail.material.color.set(TRAIL_COLORS[vehicle.health])
    overlay.add(holder, trail)
    markers.set(vehicle.id, {
      id: vehicle.id,
      routeId: vehicle.routeId,
      geo: geoFor(vehicle.routeId),
      lengthKm: findRoute(vehicle.routeId).lengthKm,
      holder,
      miniature,
      ring,
      trail,
      bodyLength: size,
      shown: vehicle.mapProgress,
      target: vehicle.mapProgress,
      gps: vehicle.positionSource === 'gps',
      speed: vehicle.mapSpeed,
      maxLean: vehicle.kind === 'superbike' || vehicle.kind === 'bicycle' ? MAX_LEAN[vehicle.kind] : 0,
      health: vehicle.health,
      offRoute: false,
      gpsTrail: [],
      gpsShown: null,
    })

    // 실제 3D 모델을 다 받으면 셰이더를 미리 컴파일한 뒤 직접 만든 모형과 바꿔 끼웁니다.
    void loadModelMiniature(vehicle.modelId, vehicle.paint.hex, 'lite').then(async (model) => {
      if (disposed || !model) return
      model.root.scale.setScalar(size / model.length)
      await precompile(renderer, model.root, camera, overlay, { cancelled: () => disposed, hold: stage.hold }).catch(() => undefined)
      // 복제본은 캐시된 원본과 형상·재질을 함께 쓰므로, 그사이 장면이 닫혔으면 정리하지 않고 버립니다.
      const marker = markers.get(vehicle.id)
      if (disposed || !marker) return
      holder.remove(marker.miniature.root)
      disposeObject(marker.miniature.root)
      holder.add(model.root)
      marker.miniature = model
      stage.invalidate()
    })
  }

  /** 준비(prepare)가 끝나기 전에 받은 마지막 프레임. 끝나면 이 프레임으로 미니어처를 만듭니다. */
  let latest = frame
  let prepared = false

  /** 새 프레임(0.5초마다): 목표 위치·속도·상태를 바꿉니다. 실제로 움직이는 일은 매 프레임 place가 합니다. */
  function setFrame(next: FleetFrame) {
    latest = next
    if (!prepared) return
    timeScale = next.timeScale
    for (const vehicle of next.vehicles) {
      if (!markers.has(vehicle.id)) addMarker(vehicle)
      const marker = markers.get(vehicle.id)!
      marker.target = vehicle.mapProgress
      marker.gps = vehicle.positionSource === 'gps'
      marker.speed = vehicle.mapSpeed
      marker.offRoute = vehicle.gps !== null && !vehicle.gps.onRoute
      // GPS 궤적이 없으면 지금 위치 한 점
      const trail: Array<[number, number]> = vehicle.gps ? (vehicle.gps.trail.length ? vehicle.gps.trail : [[vehicle.gps.lat, vehicle.gps.lng]]) : []
      marker.gpsTrail = trail.map(([lat, lng]) => toLocal(lat, lng))
      if (marker.health !== vehicle.health) {
        marker.health = vehicle.health
        marker.ring.material.color.set(HEALTH_COLORS[vehicle.health])
        marker.trail.material.color.set(TRAIL_COLORS[vehicle.health])
      }
    }
    stage.invalidate()
  }

  /** 매 프레임 탈것 하나의 자리·방향·크기·기울기·꼬리를 정합니다. */
  function place(marker: Marker, delta: number) {
    if (marker.offRoute && marker.gpsTrail.length) {
      placeOffRoute(marker, delta)
      return
    }
    // 경로 밖에서 돌아오면 옛 경로 위치에서 미끄러져 오지 않게 새 위치에서 시작합니다.
    if (marker.gpsShown) marker.shown = marker.target
    marker.gpsShown = null
    if (playing && delta > 0) {
      // 속도로 앞으로 내다보고, 서버 위치와의 차이는 천천히 메웁니다.
      // 한 바퀴 비율로 바꾼 초당 이동량: (km/h ÷ 3600) × 배속 ÷ 경로 길이(km)
      const rate = ((marker.speed / 3600) * (marker.gps ? 1 : timeScale)) / marker.lengthKm
      marker.shown += rate * delta
      // 경로가 닫혀 있어 0과 1이 이어지므로, 차이가 반 바퀴를 넘으면 반대 방향으로 봅니다.
      let gap = marker.target - marker.shown
      if (gap > 0.5) gap -= 1
      if (gap < -0.5) gap += 1
      marker.shown += gap * Math.min(1, delta * 2)
      // 0~1로 접습니다.
      marker.shown = ((marker.shown % 1) + 1) % 1
      rollWheels(marker.miniature, Math.min(marker.speed / 3.6, 9) * delta)
    } else if (!playing) {
      // 움직임을 멈추면 서버 위치에 바로 둡니다.
      marker.shown = marker.target
    }

    const u = marker.shown
    const point = marker.geo.pointAt(u)
    const direction = marker.geo.directionAt(u)
    marker.holder.position.set(point.x / METERS_PER_UNIT, 0, point.z / METERS_PER_UNIT)
    // 진행 방향을 보게 돌립니다(+x가 앞인 미니어처).
    marker.holder.rotation.y = Math.atan2(-direction.z, direction.x)
    // 멀리서도 보이도록 카메라와의 거리에 비례해 키웁니다(화면에서 늘 비슷한 크기).
    const distance = camera.position.distanceTo(marker.holder.position)
    marker.holder.scale.setScalar(distance * screenScale(distance))

    const pivot = marker.miniature.leanPivot
    if (pivot) {
      // 지도 위 굽은 길과 실제 속도로 눕는 각도(atan(v²κ/g))를 정하고, 굽은 쪽(곡선 안쪽)으로 기울입니다.
      // 지도는 빠르게 돌아도 각도는 실제 속도 기준이라, 직선에서는 서고 굽이에서만 눕습니다.
      const turn = turnRateAt(marker.geo, u)
      const angle = (Math.min(leanAngle(marker.speed, turn), marker.maxLean) * Math.PI) / 180
      pivot.rotation.x += ((Math.sign(turn) || 1) * angle - pivot.rotation.x) * (playing ? Math.min(1, delta * 4) : 1)
    }

    updateTrail(marker)

    // 위험 상태면 고리를 깜박입니다(움직임을 멈추면 깜박이지 않음).
    if (marker.health === 'critical' && playing) {
      marker.ring.material.opacity = 0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 260))
    } else {
      marker.ring.material.opacity = 0.9
    }
  }

  /**
   * 경로 밖 실차: 최근 GPS 위치에 두고(새 위치로 부드럽게 옮김) 최근 이동 방향을 보게 하며,
   * 꼬리 대신 최근 2분의 실제 궤적을 오래된 쪽이 흐리게 그립니다.
   */
  function placeOffRoute(marker: Marker, delta: number) {
    const points = marker.gpsTrail
    const target = points.at(-1)!
    marker.gpsShown ??= { ...target }
    const follow = playing ? Math.min(1, delta * 3) : 1
    marker.gpsShown.x += (target.x - marker.gpsShown.x) * follow
    marker.gpsShown.z += (target.z - marker.gpsShown.z) * follow
    // 3m 넘게 떨어진 앞 위치에서 지금 위치로 향하는 방향(제자리면 보던 방향 그대로)
    const from = [...points].reverse().find((point) => Math.hypot(point.x - target.x, point.z - target.z) > 3)
    if (from) marker.holder.rotation.y = Math.atan2(-(target.z - from.z), target.x - from.x)
    marker.holder.position.set(marker.gpsShown.x / METERS_PER_UNIT, 0, marker.gpsShown.z / METERS_PER_UNIT)
    const distance = camera.position.distanceTo(marker.holder.position)
    marker.holder.scale.setScalar(distance * screenScale(distance))
    if (playing && delta > 0) rollWheels(marker.miniature, Math.min(marker.speed / 3.6, 9) * delta)
    // 경로 밖에서는 기울기를 서서히 0으로 돌립니다.
    if (marker.miniature.leanPivot) marker.miniature.leanPivot.rotation.x *= playing ? 1 - Math.min(1, delta * 4) : 0

    // 궤적: 지나온 GPS 점들을 길이에 따라 TRAIL_SAMPLES개로 다시 나눠 그립니다.
    const path = [...points.slice(0, -1), marker.gpsShown]
    const lengths = [0]
    for (let i = 1; i < path.length; i += 1) lengths.push(lengths[i - 1]! + Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z))
    const total = lengths.at(-1)!
    marker.trail.visible = total > 1
    if (!marker.trail.visible) return
    const positions = marker.trail.geometry.getAttribute('position') as BufferAttribute
    const half = marker.holder.scale.x * 0.12
    let segment = 0
    for (let i = 0; i < TRAIL_SAMPLES; i += 1) {
      const along = (total * i) / (TRAIL_SAMPLES - 1)
      // along 거리가 들어 있는 구간을 앞에서부터 찾습니다(점이 순서대로라 되돌아가지 않음).
      while (segment < path.length - 2 && lengths[segment + 1]! < along) segment += 1
      const a = path[segment]!
      const b = path[segment + 1] ?? a
      const span = lengths[segment + 1]! - lengths[segment]! || 1
      const t = Math.min(1, Math.max(0, (along - lengths[segment]!) / span))
      const dx = (b.x - a.x) / span
      const dz = (b.z - a.z) / span
      const x = (a.x + (b.x - a.x) * t) / METERS_PER_UNIT
      const z = (a.z + (b.z - a.z) * t) / METERS_PER_UNIT
      // 궤적 양옆 꼭짓점(지면보다 1cm 위라 경로와 겹쳐 깜빡이지 않음)
      positions.setXYZ(i * 2, x - dz * half, 0.01, z + dx * half)
      positions.setXYZ(i * 2 + 1, x + dz * half, 0.01, z - dx * half)
    }
    positions.needsUpdate = true
  }

  /**
   * 지나온 길을 따라 꼬리를 그립니다. 미니어처 뒤끝에서 시작해 화면에 보이는 미니어처 길이에 속도를 곱한 만큼 남기므로,
   * 빠를수록 길고 멈추면 사라집니다. 폭은 꼬리 끝으로 갈수록 가늘어집니다.
   */
  function updateTrail(marker: Marker) {
    const size = marker.holder.scale.x
    const length = size * Math.min(3, marker.speed / 20)
    marker.trail.visible = length > 0.001
    if (!marker.trail.visible) return
    // 장면 길이 → 경로 위치(0~1) 단위
    const toProgress = METERS_PER_UNIT / marker.geo.length
    // 미니어처 가운데에서 뒤끝까지(반 길이)는 비웁니다.
    const head = marker.shown - ((size * marker.bodyLength) / 2) * toProgress
    const span = Math.min(0.5, length * toProgress)
    const positions = marker.trail.geometry.getAttribute('position') as BufferAttribute
    for (let i = 0; i < TRAIL_SAMPLES; i += 1) {
      const t = i / (TRAIL_SAMPLES - 1)
      const u = head - span * (1 - t)
      const point = marker.geo.pointAt(u)
      const direction = marker.geo.directionAt(u)
      const half = size * 0.16 * (0.25 + 0.75 * t)
      const x = point.x / METERS_PER_UNIT
      const z = point.z / METERS_PER_UNIT
      positions.setXYZ(i * 2, x - direction.z * half, 0.01, z + direction.x * half)
      positions.setXYZ(i * 2 + 1, x + direction.z * half, 0.01, z - direction.x * half)
    }
    positions.needsUpdate = true
  }

  /** 따라가는 탈것으로 카메라를 부드럽게 옮깁니다. */
  function followCamera(delta: number) {
    const marker = followId ? markers.get(followId) : null
    if (!marker) return
    // 대상이 움직인 만큼 카메라도 옮겨, 사용자가 돌려 둔 각도를 유지합니다.
    previousTarget.copy(controls.target)
    const smoothing = playing ? Math.min(1, delta * 4) : 1
    controls.target.lerp(marker.holder.position, smoothing)
    camera.position.add(controls.target.clone().sub(previousTarget))
  }

  /** 3D 좌표를 캔버스의 px 좌표로 바꿉니다. project(camera)는 -1~1 화면 좌표로 바꾸고, z가 1 이상이면 카메라 뒤입니다. */
  function project(id: string, position: Vector3, lift: number, view: LabelSize): ProjectedPoint {
    projected.copy(position)
    projected.y += lift
    projected.project(camera)
    return {
      id,
      x: ((projected.x + 1) / 2) * view.width,
      y: ((1 - projected.y) / 2) * view.height,
      visible: projected.z < 1 && Math.abs(projected.x) <= 1.1 && Math.abs(projected.y) <= 1.1,
    }
  }

  /** 매 프레임: 탈것 자리 → 카메라 따라가기 → 컨트롤 → 이름표 좌표를 화면에 알림 */
  function update(delta: number) {
    if (followId === null && fittedAspect > 0 && fittedAspect !== camera.aspect) showOverview()
    for (const marker of markers.values()) place(marker, delta)
    followCamera(delta)
    controls.update()
    const view = { width: canvas.clientWidth, height: canvas.clientHeight }
    const points: ProjectedPoint[] = []
    for (const marker of markers.values()) {
      // 이름표는 미니어처 위(크기의 55%)에, baseY는 바닥
      const top = project(marker.id, marker.holder.position, marker.holder.scale.x * 0.55, view)
      points.push({ ...top, baseY: project(marker.id, marker.holder.position, 0, view).y })
    }
    for (const item of places) points.push(project(item.id, item.position, 0, view))
    onProject(points, view)
  }

  /** 따라갈 탈것을 바꿉니다(null이면 전체 보기). */
  function setFollow(id: string | null) {
    followId = id
    if (!prepared) return
    const marker = id === null ? undefined : markers.get(id)
    emphasize(marker?.routeId ?? null)
    if (id === null) {
      showOverview()
    } else if (marker) {
      controls.target.copy(marker.holder.position)
      camera.position.copy(marker.holder.position).add(FOLLOW_OFFSET)
    }
    stage.invalidate()
  }

  // 지도에서 탈것을 누르면 그 탈것을 따라갑니다(끌어서 돌린 경우는 제외: 누른 곳과 뗀 곳이 5px 넘게 다르면 끌기).
  // Raycaster: 화면의 한 점에서 3D 장면으로 광선을 쏘아 맞은 물체를 찾는 도구
  const raycaster = new Raycaster()
  const pointer = new Vector2()
  let downAt: { x: number; y: number } | null = null
  const onPointerDown = (event: PointerEvent) => {
    downAt = { x: event.clientX, y: event.clientY }
  }
  const onPointerUp = (event: PointerEvent) => {
    if (!downAt || Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 5) return
    const rect = canvas.getBoundingClientRect()
    // 캔버스 안 px 좌표 → -1~1 화면 좌표(y는 위가 +)
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(pointer, camera as PerspectiveCamera)
    const hit = raycaster.intersectObjects(
      [...markers.values()].map((m) => m.holder),
      true,
    )[0]
    let node: Object3D | null = hit?.object ?? null
    while (node && !node.userData.vehicleId) node = node.parent
    const picked: unknown = node?.userData.vehicleId
    if (typeof picked === 'string') onPick(picked)
  }
  // 포인터 리스너 두 개를 한꺼번에 떼려고 컨트롤러 하나에 겁니다.
  const pointerEvents = new AbortController()
  canvas.addEventListener('pointerdown', onPointerDown, { signal: pointerEvents.signal })
  canvas.addEventListener('pointerup', onPointerUp, { signal: pointerEvents.signal })

  /**
   * 무거운 준비(반사 환경 계산, 직접 만든 미니어처)를 작업 여러 개로 나눠 하고, 장면의 셰이더를 막지 않게 미리 컴파일한 뒤
   * 첫 화면을 그립니다. 한 작업에 몰면 메인 스레드가 수백 ms 멈추고, 처음 그릴 때 컴파일하면 끝날 때까지 기다리며 멈춥니다.
   */
  async function prepare() {
    await nextTask()
    if (disposed) return
    disposeEnvironment = applyStudioEnvironment(renderer, overlay, 0.6)
    for (const vehicle of latest.vehicles) {
      await nextTask()
      if (disposed) return
      if (!markers.has(vehicle.id)) addMarker(vehicle)
    }
    prepared = true
    setFrame(latest)
    if (followId !== null) setFollow(followId)
    await Promise.all([
      precompile(renderer, scene, camera, scene, { cancelled: () => disposed }),
      precompile(renderer, overlay, camera, overlay, { cancelled: () => disposed }),
    ])
  }
  // 준비가 끝날 때까지 그리지 않습니다.
  stage.hold(prepare())
  stage.setPlaying(playing)

  return {
    setFrame,
    setFollow,
    setPlaying(next: boolean) {
      playing = next
      stage.setPlaying(next)
    },
    // 정리: 리스너·컨트롤·조명 환경·지도·경로·바닥, 마지막으로 무대(렌더러)
    dispose() {
      disposed = true
      pointerEvents.abort()
      controls.dispose()
      disposeEnvironment()
      if (seoul) disposeObject(seoul)
      fade?.dispose()
      disposeObject(routeLayers)
      disposeObject(ground)
      stage.dispose()
    },
  }
}

// 장면 조작 메서드들의 타입
export type TrackerScene = ReturnType<typeof createTrackerScene>
