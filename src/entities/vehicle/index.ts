// [파일 설명] vehicle 엔터티의 공개 API(three.js 없이 쓰는 것). 분류·모델 정보, 실시간 스트림, 선택 함수, 작은 화면 조각을 내보냅니다.
// three.js가 필요한 미니어처는 '@entities/vehicle/index.three'에 있습니다(화면 조각이 three.js를 받지 않게).
export { CATEGORY_LABELS, VEHICLE_CATEGORIES } from './config/categories'
export { MODEL_PROFILES } from './config/models'
export { useLiveFleet } from './model/live-fleet'
export { activeIssues, fleetSummary } from './model/selectors'
export { MetricReadout } from './ui/metric-readout'
export { VehicleCard } from './ui/vehicle-card'
