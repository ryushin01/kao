// [파일 설명] 탈것 분류(세단·슈퍼카 등)의 이름·설명·대표 모델입니다. 소개 화면의 분류 버튼과 관제 센터의 분류 필터가 씁니다.
import type { VehicleKind, VehicleModelId } from '@shared/api'

/** 분류 하나 */
export interface VehicleCategory {
  kind: VehicleKind
  label: string
  description: string
  /**
   * 분류를 대표하는 모델. 이 모델의 3D 미니어처를 분류 소개에 쓰고, 같은 모델의 등록 탈것이 관제 지도에서 달립니다
   * (분류를 더하면 서버 fleet-specs에도 탈것을 더합니다. server/utils/fleet-specs.test.ts가 확인합니다).
   */
  representative: VehicleModelId
}

/** 탈것 분류. 같은 분류에 탈것이 늘어나도 이 목록과 순서를 그대로 씁니다. readonly 배열이라 실수로 push할 수 없습니다. */
export const VEHICLE_CATEGORIES: readonly VehicleCategory[] = [
  { kind: 'sedan', label: '세단', description: '도심과 고속도로를 오가는 일상용 승용차', representative: 'genesis-g80' },
  { kind: 'supercar', label: '슈퍼카', description: '고출력 엔진과 카본 세라믹 브레이크를 쓰는 고성능 차', representative: 'lamborghini-aventador' },
  { kind: 'superbike', label: '슈퍼바이크', description: '서킷을 달리는 고성능 모터사이클', representative: 'ducati-panigale-v4s' },
  { kind: 'bicycle', label: '자전거', description: '사람 힘으로 달리는 접이식 자전거', representative: 'strida-lt' },
  { kind: 'ev', label: '전기자동차', description: '배터리와 전기 모터로 달리는 차', representative: 'genesis-essentia' },
  { kind: 'suv', label: 'SUV', description: '지상고가 높아 험한 길도 다니는 다목적 차', representative: 'renault-arkana' },
  { kind: 'mpv', label: 'MPV', description: '넓은 실내에 여럿이 타는 다인승 차', representative: 'toyota-alphard' },
]

// 분류 → 한국어 이름 표. Object.fromEntries는 [키, 값] 쌍 배열을 객체로 바꿉니다.
// 그 결과 타입이 일반 객체로 넓어져, 모든 분류가 들어 있음을 as로 알려 줍니다(목록이 모든 분류를 담는 것은 categories.test.ts가 확인).
export const CATEGORY_LABELS = Object.fromEntries(VEHICLE_CATEGORIES.map((category) => [category.kind, category.label])) as Record<VehicleKind, string>
