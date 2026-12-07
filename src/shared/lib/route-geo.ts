// [파일 설명] 위도·경도와 관제 지도 좌표(지도 중심 기준 m) 사이를 오가고, 닫힌 경로 위 위치(0 이상 1 미만)를 계산합니다.
// 관제 지도(three.js), 서버(GPS를 경로 위치로), 데모 장치·지도 생성 스크립트(Node)가 함께 쓰므로
// 타입만 가져오고 다른 모듈을 쓰지 않습니다(Node가 TS 파일을 그대로 불러올 수 있게).
// 서울 도심 정도의 좁은 범위라 지구를 평면으로 보는 등장방형 근사(equirectangular)로 충분합니다.
import type { RouteDefinition } from '../config/routes'

/** 관제 지도 중심(서울 도심과 한강 사이). as const로 값을 바꿀 수 없는 리터럴 타입으로 고정합니다. */
export const MAP_CENTER = { lat: 37.54, lng: 126.961 } as const
// 위도 1도의 길이(m). 지구 둘레 약 40,075km ÷ 360
const METERS_PER_DEGREE = 111_320
// 경도 1도의 길이는 위도가 높을수록 짧아져 cos(위도)를 곱합니다. 지도 중심 위도로 한 번만 계산해 둡니다.
const COS_CENTER = Math.cos((MAP_CENTER.lat * Math.PI) / 180)

/** 위도·경도 → 지도 좌표(m). x는 동쪽, z는 남쪽이 +입니다(three.js에서 지도를 위에서 보면 -z가 북쪽). */
export function toLocal(lat: number, lng: number) {
  return { x: (lng - MAP_CENTER.lng) * METERS_PER_DEGREE * COS_CENTER, z: -(lat - MAP_CENTER.lat) * METERS_PER_DEGREE }
}

/** 지도 좌표(m) → 위도·경도(toLocal의 역함수) */
export function fromLocal(x: number, z: number) {
  return { lat: MAP_CENTER.lat - z / METERS_PER_DEGREE, lng: MAP_CENTER.lng + x / (METERS_PER_DEGREE * COS_CENTER) }
}

/** GPS 한 점을 경로에 맞춘 결과 */
export interface RouteMatch {
  /** 경로 위 위치(0 이상 1 미만, 길이 기준. 0.5면 한 바퀴의 절반 지점) */
  progress: number
  /** 경로에서 떨어진 거리(m). 크면 '경로 밖'으로 봅니다. */
  distance: number
}

/** 닫힌 경로 하나를 다루는 함수 묶음 */
export interface RouteGeo {
  /** 한 바퀴 길이(m, 지도 좌표 기준) */
  length: number
  /** 경로 위 위치의 지도 좌표(m) */
  pointAt: (progress: number) => { x: number; z: number }
  /** 경로 위 위치에서 진행 방향(지도 좌표의 단위 벡터: 길이 1인 방향) */
  directionAt: (progress: number) => { x: number; z: number }
  /** 경로 위 위치의 위도·경도 */
  toLatLng: (progress: number) => { lat: number; lng: number }
  /** 위도·경도를 경로에서 가장 가까운 위치로 */
  match: (lat: number, lng: number) => RouteMatch
}

/**
 * 경로 위 위치에서 굽은 정도(곡률, 1/m, 부호 있음: 진행 방향 기준 오른쪽으로 꺾이면 +).
 * 앞뒤 window(m) 지점의 진행 방향이 바뀐 각도를 그 거리로 나눕니다. 직선이면 0, 반지름 r인 원이면 1/r에 가깝습니다.
 */
export function turnRateAt(geo: RouteGeo, progress: number, window = 25) {
  // window(m)를 경로 위 위치(0~1) 단위로 바꿉니다.
  const offset = window / geo.length
  const before = geo.directionAt(progress - offset)
  const after = geo.directionAt(progress + offset)
  // 두 방향 벡터 사이의 부호 있는 각도: atan2(외적, 내적). 외적의 부호가 왼쪽·오른쪽을 알려 줍니다.
  const turn = Math.atan2(before.x * after.z - before.z * after.x, before.x * after.x + before.z * after.z)
  // 각도 ÷ 거리(앞뒤 합 2·window) = 곡률
  return turn / (2 * window)
}

/** 굽은 길을 이 속도(km/h)로 돌 때 이륜차가 눕는 각도(°): atan(v²κ / g). 원심력과 중력이 맞서는 각도입니다. */
export function leanAngle(speedKmh: number, curvature: number) {
  // km/h → m/s
  const speed = speedKmh / 3.6
  // 라디안 → 도(×180/π). 9.81은 중력 가속도(m/s²)
  return (Math.atan((speed * speed * Math.abs(curvature)) / 9.81) * 180) / Math.PI
}

/** 닫힌 경로(마지막 점 → 첫 점으로 이어짐)를 길이 기준으로 다루는 함수 묶음을 만듭니다. */
export function createRouteGeo(route: Pick<RouteDefinition, 'path'>): RouteGeo {
  // 경로의 위도·경도 점들을 미리 지도 좌표로 바꿔 둡니다.
  const points = route.path.map(([lat, lng]) => toLocal(lat, lng))
  const count = points.length
  // cumulative[i]: 첫 점부터 i번째 점까지 거리, cumulative[count]: 한 바퀴(누적 거리 표)
  const cumulative = [0]
  for (let i = 0; i < count; i += 1) {
    // ! (non-null 단언): 배열 범위 안이라 undefined가 아님을 타입 검사기에 알립니다(tsconfig의 noUncheckedIndexedAccess 때문).
    const a = points[i]!
    // % count: 마지막 점 다음은 첫 점(닫힌 경로)
    const b = points[(i + 1) % count]!
    cumulative.push(cumulative[i]! + Math.hypot(b.x - a.x, b.z - a.z))
  }
  const length = cumulative[count]!

  /** 위치가 들어 있는 구간(i번째 점 → 다음 점)과 그 구간 안의 비율 t(0~1) */
  const locate = (progress: number) => {
    // 위치를 0 이상 1 미만으로 접은 뒤(음수·1 이상도 처리) 길이(m)로 바꿉니다.
    const target = (((progress % 1) + 1) % 1) * length
    // 이진 탐색: 누적 거리 표에서 target 이하인 가장 큰 칸을 찾습니다. 점이 수백 개여도 열 번 안쪽으로 찾습니다.
    let low = 0
    let high = count - 1
    while (low < high) {
      // >> 1은 2로 나눈 몫(정수). +1은 low가 mid에 멈춰 무한 반복하지 않게 위쪽 가운데를 고르는 것입니다.
      const mid = (low + high + 1) >> 1
      if (cumulative[mid]! <= target) low = mid
      else high = mid - 1
    }
    // 구간 길이가 0이면(같은 점이 두 번) 나누지 않습니다.
    const span = cumulative[low + 1]! - cumulative[low]!
    return { index: low, t: span === 0 ? 0 : (target - cumulative[low]!) / span }
  }

  // 경로 위 위치의 좌표: 구간 양 끝 점을 비율 t로 섞습니다(선형 보간).
  const pointAt = (progress: number) => {
    const { index, t } = locate(progress)
    const a = points[index]!
    const b = points[(index + 1) % count]!
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
  }

  // 진행 방향: 구간 끝 점 - 시작 점을 길이로 나눈 단위 벡터. 길이가 0이면 1로 나눠 0으로 나누기를 피합니다.
  const directionAt = (progress: number) => {
    const { index } = locate(progress)
    const a = points[index]!
    const b = points[(index + 1) % count]!
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return { x: (b.x - a.x) / d, z: (b.z - a.z) / d }
  }

  // 모든 구간에 점 p를 수직으로 내려 가장 가까운 곳을 찾습니다(점과 선분 사이 거리).
  const match = (lat: number, lng: number): RouteMatch => {
    const p = toLocal(lat, lng)
    let best = { progress: 0, distance: Number.POSITIVE_INFINITY }
    for (let i = 0; i < count; i += 1) {
      const a = points[i]!
      const b = points[(i + 1) % count]!
      const dx = b.x - a.x
      const dz = b.z - a.z
      const span = dx * dx + dz * dz
      // 선분 위 투영 비율 t를 0~1로 자릅니다(선분 밖으로 나가지 않게).
      const t = span === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / span))
      const distance = Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z)
      // 더 가까우면 그 위치(누적 거리 + 구간 안 거리 ÷ 한 바퀴)를 기억합니다.
      if (distance < best.distance) best = { progress: ((cumulative[i]! + Math.sqrt(span) * t) / length) % 1, distance }
    }
    return best
  }

  return {
    length,
    pointAt,
    directionAt,
    toLatLng: (progress) => {
      const { x, z } = pointAt(progress)
      return fromLocal(x, z)
    },
    match,
  }
}
