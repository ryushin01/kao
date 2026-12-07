// [파일 설명] 관제 프레임에서 화면에 필요한 값을 골라 내는 순수 함수(선택자)입니다.
import type { FleetFrame, Issue, VehicleSnapshot } from '@shared/api'

/** 해결되지 않은(조치 필요·조치 중) 문제만 */
export function activeIssues(vehicle: VehicleSnapshot): Issue[] {
  return vehicle.issues.filter((issue) => issue.status !== 'resolved')
}

/** 관제 센터 요약 숫자: 탈것 수, 조치 필요·조치 중·위험 건수 */
export function fleetSummary(frame: FleetFrame) {
  // flatMap: 탈것마다 문제 배열을 만들고 한 줄로 펼칩니다.
  const issues = frame.vehicles.flatMap(activeIssues)
  return {
    vehicles: frame.vehicles.length,
    open: issues.filter((issue) => issue.status === 'open').length,
    resolving: issues.filter((issue) => issue.status === 'resolving').length,
    critical: issues.filter((issue) => issue.severity === 'critical').length,
  }
}
