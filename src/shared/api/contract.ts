/**
 * 서버(Nitro)와 화면이 함께 쓰는 관제 데이터 계약입니다.
 * 서버는 이 타입으로 프레임을 만들고, 화면은 같은 타입으로 읽습니다.
 */

export type VehicleKind = 'sedan' | 'supercar' | 'superbike' | 'bicycle' | 'ev' | 'suv' | 'mpv'

export type VehicleModelId =
  | 'genesis-g80'
  | 'lamborghini-aventador'
  | 'ducati-panigale-v4s'
  | 'strida-lt'
  | 'genesis-essentia'
  | 'renault-arkana'
  | 'toyota-alphard'

export type HealthState = 'nominal' | 'warning' | 'critical'

export type Severity = Exclude<HealthState, 'nominal'>

export type IssueStatus = 'open' | 'resolving' | 'resolved'

export type ActionCode =
  | 'cooling-mode'
  | 'power-limit'
  | 'speed-limit'
  | 'tpms-recalibrate'
  | 'notify-rider'
  | 'traction-boost'
  | 'eco-power'
  | 'dispatch-service'

export interface MetricReading {
  key: string
  label: string
  unit: string
  value: number
  min: number
  max: number
  /** 경고 기준값. 없으면 관찰만 하는 지표입니다. */
  warn: number | null
  /** 위험 기준값 */
  crit: number | null
  /** high: 기준값보다 높으면 문제, low: 낮으면 문제 */
  direction: 'high' | 'low'
  /** 소수점 자릿수 */
  precision: number
  state: HealthState
}

export interface Issue {
  id: string
  vehicleId: string
  metricKey: string
  severity: Severity
  title: string
  detail: string
  detectedAt: number
  status: IssueStatus
  actions: ActionCode[]
  resolvedBy?: ActionCode
  resolvedAt?: number
  /** live: 실차 측정값이 기준을 넘어 연 문제, simulated: 시뮬레이션 문제 */
  source: 'live' | 'simulated'
  /** 실측 문제가 조치 중일 때: awaiting(차량 응답 대기), recovering(차량이 적용했고 지표가 돌아오기를 기다림) */
  stage?: 'awaiting' | 'recovering'
}

export interface VehicleSnapshot {
  id: string
  modelId: VehicleModelId
  kind: VehicleKind
  maker: string
  model: string
  year: number
  plate: string
  member: string
  paint: { name: string; hex: string }
  routeId: string
  /** live: 실제 차량에서 30초 안에 측정값이 들어옴, simulated: 시뮬레이션 */
  source: 'live' | 'simulated'
  /** 경로 위 위치(0 이상 1 미만). 시뮬레이션은 실제 속도 기준, GPS는 실제 위치 */
  progress: number
  /** 관제 지도 위 위치(0 이상 1 미만). 시뮬레이션은 움직임이 보이도록 FleetFrame.timeScale배 빠르게 돌고, GPS는 progress와 같습니다. */
  mapProgress: number
  /**
   * 관제 지도 위치에서의 속도(km/h). 시뮬레이션은 지도 위치가 실제 위치와 달라(신호에 서 있어도 지도에서는 달리는 중일 수 있음)
   * 따로 주고, 지도는 이 속도의 timeScale배로 움직입니다. GPS는 speed와 같습니다.
   */
  mapSpeed: number
  /** 매시 정각부터 센 바퀴 수 */
  lap: number
  /** gps: 실차 GPS가 경로 위에 있음, simulated: 시뮬레이션 위치 */
  positionSource: 'gps' | 'simulated'
  /**
   * 최근 30초 안의 실차 GPS 위치. onRoute가 false면 경로에서 150m 넘게 벗어나 있고, 관제 지도는 이 실제 위치에 그립니다.
   * trail은 최근 2분의 GPS 위치(오래된 것부터, 최대 60점)로, 지나온 길을 그리는 데 씁니다.
   */
  gps: { lat: number; lng: number; at: number; onRoute: boolean; trail: Array<[number, number]> } | null
  speed: number
  /** 원격 조치로 걸린 속도 제한(km/h). 없으면 null */
  speedCap: number | null
  health: HealthState
  metrics: MetricReading[]
  issues: Issue[]
}

export interface ActionLogEntry {
  id: string
  vehicleId: string
  issueId: string
  action: ActionCode
  at: number
  /** sent: 명령 전송, completed: 조치 완료, failed: 실차가 적용하지 못했거나 응답이 없음 */
  phase: 'sent' | 'completed' | 'failed'
  message: string
}

export interface FleetFrame {
  at: number
  /** 관제 지도 위치(mapProgress)의 배속. 바퀴 수와 진행률은 실제 속도 기준입니다. */
  timeScale: number
  vehicles: VehicleSnapshot[]
  log: ActionLogEntry[]
}

export interface RemoteActionRequest {
  issueId: string
  action: ActionCode
}

export interface RemoteActionResponse {
  entry: ActionLogEntry
  vehicle: VehicleSnapshot
}

export const ACTIONS: Record<ActionCode, { label: string; description: string }> = {
  'cooling-mode': { label: '냉각 모드', description: '냉각 팬과 펌프를 최대로 돌리고 엔진 회전수를 낮춥니다.' },
  'power-limit': { label: '출력 제한', description: 'ECU 출력 지도를 보호 모드로 바꿔 최고 출력을 60%로 묶습니다.' },
  'speed-limit': { label: '속도 제한', description: '최고 속도를 평소의 60%로 묶고(도심이면 시속 30km) 계기판에 안내를 띄웁니다.' },
  'tpms-recalibrate': { label: 'TPMS 재보정', description: '타이어 공기압 센서를 다시 맞춰 잘못된 경보를 걸러 냅니다.' },
  'notify-rider': { label: '운전자 알림', description: '계기판과 운전자 휴대폰으로 점검 안내를 보냅니다.' },
  'traction-boost': { label: '트랙션 강화', description: '트랙션·윌리 컨트롤 단계를 올려 미끄러짐을 줄입니다.' },
  'eco-power': { label: '절전 모드', description: '부가 장치 전원을 끊어 배터리 소모를 줄입니다.' },
  'dispatch-service': { label: '긴급 출동', description: '가장 가까운 협력 정비소에 현장 출동을 요청합니다.' },
}

export const HEALTH_LABELS: Record<HealthState, string> = {
  nominal: '정상',
  warning: '경고',
  critical: '위험',
}

export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  open: '조치 필요',
  resolving: '조치 중',
  resolved: '해결됨',
}

export type UserRole = 'operator' | 'member'

export interface SessionUser {
  id: string
  login: string
  name: string
  role: UserRole
  /** 볼 수 있는 탈것 id. 관제 요원은 전체 */
  vehicleIds: string[]
}

export interface SessionResponse {
  user: SessionUser | null
  /** 웹 푸시 공개 키(서버에 설정이 없으면 null) */
  pushPublicKey: string | null
  /** 운영 DB에 닿지 못해 데모 시뮬레이션(데모 계정, 서버 메모리)으로 대신 보여 주는 중인지 */
  demoFallback: boolean
}

export interface LoginRequest {
  login: string
  password: string
}

export interface HistoryResponse {
  vehicleId: string
  metric: MetricReading
  from: number
  to: number
  samples: Array<{ at: number; value: number }>
  /** samples 가운데 실차 측정값으로 채운 점의 수(나머지는 시뮬레이션) */
  liveSamples: number
}

/** 로그인하지 않아도 보는 소개 화면용 요약 */
export interface ShowroomResponse {
  vehicles: Array<Pick<VehicleSnapshot, 'id' | 'modelId' | 'kind' | 'maker' | 'model' | 'paint' | 'speed' | 'metrics'>>
  summary: { vehicles: number; open: number }
  /** 운영 DB에 닿지 못해 데모 시뮬레이션으로 대신 보여 주는 중인지 */
  demoFallback: boolean
}

/** 로그인 화면에 보여 주는 데모 계정(비밀번호는 모두 같음) */
export const DEMO_PASSWORD = 'kao-demo-2026'
type DemoAccount = { login: string; name: string; role: UserRole; vehicleIds: string[]; description: string }
/** 회원은 등록 탈것 한 대씩입니다(서버 fleet-specs의 탈것과 같은 순서·id). */
const DEMO_MEMBERS: DemoAccount[] = [
  { login: 'member01', name: '가상 회원 01', role: 'member', vehicleIds: ['kao-0001'], description: 'Genesis G80' },
  { login: 'member02', name: '가상 회원 02', role: 'member', vehicleIds: ['kao-0002'], description: 'Lamborghini Aventador' },
  { login: 'member03', name: '가상 회원 03', role: 'member', vehicleIds: ['kao-0003'], description: 'Ducati Panigale V4 S' },
  { login: 'member04', name: '가상 회원 04', role: 'member', vehicleIds: ['kao-0004'], description: 'STRiDA LT' },
  { login: 'member05', name: '가상 회원 05', role: 'member', vehicleIds: ['kao-0005'], description: 'Genesis Essentia Concept' },
  { login: 'member06', name: '가상 회원 06', role: 'member', vehicleIds: ['kao-0006'], description: 'Renault Arkana' },
  { login: 'member07', name: '가상 회원 07', role: 'member', vehicleIds: ['kao-0007'], description: 'Toyota Alphard' },
]
/** 등록 탈것 수(회원마다 한 대). 서버 fleet-specs와 같은지 fleet-specs.test.ts가 확인합니다. */
export const FLEET_SIZE = DEMO_MEMBERS.flatMap((member) => member.vehicleIds).length
export const DEMO_ACCOUNTS: DemoAccount[] = [
  { login: 'operator', name: '관제 요원', role: 'operator', vehicleIds: [], description: `${FLEET_SIZE}대 전체 관제와 원격 조치` },
  ...DEMO_MEMBERS,
]
