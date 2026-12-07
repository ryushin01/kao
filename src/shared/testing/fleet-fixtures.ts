// [파일 설명] 테스트와 Storybook 스토리에서 쓰는 가상 관제 데이터(픽스처)입니다. 서버 없이 화면 조각을 그려 볼 때 씁니다.
// 픽스처: 테스트마다 같은 입력을 주려고 미리 만들어 둔 고정 데이터를 부르는 말입니다.
import type { FleetFrame, Issue, MetricReading, VehicleSnapshot } from '../api'

// 경고 상태의 냉각수 온도 지표(경고 105, 위험 115 사이 값)
export const metricFixture: MetricReading = {
  key: 'coolant',
  label: '냉각수 온도',
  unit: '°C',
  value: 108.4,
  min: 40,
  max: 130,
  warn: 105,
  crit: 115,
  direction: 'high',
  precision: 1,
  state: 'warning',
}

// 조치가 필요한 시뮬레이션 문제 하나. 시각은 Date.UTC로 고정해 시간대와 상관없이 같은 값이 됩니다.
export const issueFixture: Issue = {
  id: 'kao-0001-coolant-1',
  vehicleId: 'kao-0001',
  metricKey: 'coolant',
  severity: 'warning',
  title: '냉각수 과열',
  detail: '냉각수 온도가 기준을 넘었습니다. 라디에이터 팬이나 수온 조절기 이상일 수 있습니다.',
  detectedAt: Date.UTC(2026, 10, 12, 11, 30, 0),
  status: 'open',
  actions: ['cooling-mode', 'power-limit', 'dispatch-service'],
  source: 'simulated',
}

/** 실차 측정값이 기준을 넘어 연 문제. 명령을 보내고 차량 응답을 기다리는 중 */
export const liveIssueFixture: Issue = {
  // ...issueFixture: 위 문제를 복사한 뒤 아래 속성만 바꿉니다(전개 문법).
  ...issueFixture,
  id: 'live-kao-0001-coolant-1794464400000',
  source: 'live',
  status: 'resolving',
  stage: 'awaiting',
}

// 세단 한 대(경고 1건)
export const vehicleFixture: VehicleSnapshot = {
  id: 'kao-0001',
  modelId: 'genesis-g80',
  kind: 'sedan',
  maker: 'Genesis',
  model: 'G80',
  year: 2025,
  plate: 'K-0001',
  member: '가상 회원 01',
  paint: { name: 'Vik Black', hex: '#0e0f11' },
  routeId: 'downtown',
  source: 'simulated',
  progress: 0.42,
  mapProgress: 0.04,
  mapSpeed: 72,
  lap: 3,
  positionSource: 'simulated',
  gps: null,
  speed: 72,
  speedCap: null,
  health: 'warning',
  metrics: [metricFixture],
  issues: [issueFixture],
}

/** 세단(경고 1건)과 슈퍼카(위험 1건, 조치 기록 1건)가 달리는 관제 화면 */
export const fleetFrameFixture: FleetFrame = {
  at: Date.UTC(2026, 10, 12, 11, 31, 0),
  timeScale: 12,
  vehicles: [
    vehicleFixture,
    {
      ...vehicleFixture,
      id: 'kao-0002',
      modelId: 'lamborghini-aventador',
      kind: 'supercar',
      maker: 'Lamborghini',
      model: 'Aventador',
      plate: 'K-0002',
      member: '가상 회원 02',
      speedCap: 80,
      health: 'critical',
      issues: [
        {
          ...issueFixture,
          id: 'kao-0002-oil-1',
          vehicleId: 'kao-0002',
          severity: 'critical',
          title: '엔진오일 과열',
          detectedAt: issueFixture.detectedAt + 1000,
        },
      ],
    },
  ],
  log: [
    {
      id: 'log-1',
      vehicleId: 'kao-0002',
      issueId: 'kao-0002-oil-1',
      action: 'power-limit',
      at: Date.UTC(2026, 10, 12, 11, 30, 30),
      phase: 'sent',
      message: '출력 제한 명령을 보냈습니다.',
    },
  ],
}
