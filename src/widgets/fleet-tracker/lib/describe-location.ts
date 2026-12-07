// [파일 설명] 실제 GPS 위치를 '반포대교 남동쪽 약 3.2km'처럼 글로 바꿉니다. 3D 지도를 보지 못할 때(WebGL 미지원, 화면 낭독기) 표에서 위치를 알 수 있게 합니다.
import { MAP_PLACES } from '../config/places'

// 8방위(45도씩)
const DIRECTIONS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'] as const
// 위도 1도의 길이(m)
const METERS_PER_DEGREE = 111_195

/** 실제 위치(위도·경도)를 관제 지도에 이름이 뜨는 곳 가운데 가장 가까운 곳의 방향과 거리로 나타냅니다. */
export function describeLocation(lat: number, lng: number): string {
  let nearest = { name: '', distance: Infinity, east: 0, north: 0 }
  for (const place of MAP_PLACES) {
    // 지명 기준 동쪽·북쪽으로 몇 m 떨어졌는지(좁은 범위라 평면으로 봄)
    const east = (lng - place.lng) * METERS_PER_DEGREE * Math.cos((place.lat * Math.PI) / 180)
    const north = (lat - place.lat) * METERS_PER_DEGREE
    const distance = Math.hypot(east, north)
    if (distance < nearest.distance) nearest = { name: place.name, distance, east, north }
  }
  // 50m 안이면 방향 없이 '부근'
  if (nearest.distance < 50) return `${nearest.name} 부근`
  // 방위각(북=0°, 시계 방향). atan2(동, 북)으로 구하고 0~360으로 맞춥니다.
  const bearing = ((Math.atan2(nearest.east, nearest.north) * 180) / Math.PI + 360) % 360
  // 가장 가까운 8방위 칸
  const direction = DIRECTIONS[Math.round(bearing / 45) % DIRECTIONS.length]
  // 1km 미만은 50m 단위, 그 이상은 0.1km 단위로 반올림
  const distance = nearest.distance < 1000 ? `${Math.round(nearest.distance / 50) * 50}m` : `${(nearest.distance / 1000).toFixed(1)}km`
  return `${nearest.name} ${direction}쪽 약 ${distance}`
}
