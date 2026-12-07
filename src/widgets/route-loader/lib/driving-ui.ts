// [파일 설명] 로딩 화면의 Rive 파일(public/rive/driving-ui.riv, Noushin.Pourmirza의 Futuristic Driving UI Concept, CC BY 4.0)과
// 맞춘 이름과 값입니다. 파일 안의 이름은 런타임으로 읽어 확인했습니다(README 출처 표).
// Rive 기초 낱말: 아트보드(그림판 하나), 상태 머신(입력에 따라 애니메이션을 고르는 규칙), 뷰 모델(코드에서 값을 넣는 데이터 바인딩 묶음)
// - 아트보드 'Artboard', 상태 머신 'Startup-SM'(입력: dashboardReady·isAccelerating 불리언, Click 트리거).
// dashboardReady만 켭니다(시동 화면 건너뛰기).
// - 데이터 바인딩 뷰 모델 'DashboardVM': speedValue·speedControl·arcValue·navArrowControl(숫자), gear(문자열),
// drivingMode(열거: Default·Eco·Sport·Autonomous), weatherTrigger(불리언), primaryColor·secondaryColor(색),
// propertyOfAcceleratingVM('AcceleratingVM': pressBoolean 불리언, confirmed 트리거)
// Rive 런타임 없이 값만 계산하는 순수 모듈이라 단위 테스트가 쉽습니다.
export const DRIVING_UI_SRC = '/rive/driving-ui.riv'
export const DRIVING_UI_ARTBOARD = 'Artboard'
export const DRIVING_UI_STATE_MACHINE = 'Startup-SM'
export const DRIVING_UI_ACCELERATOR = 'propertyOfAcceleratingVM'

/** 계기판 최고 속도(km/h). 눈금이 0~240입니다. */
export const MAX_SPEED = 240
/** 파일의 arcValue 기본값(멈춘 상태)과 최고 속도일 때의 값. 파일 안에서 arcValue = 20 + 속도 × 58/240으로 이어집니다. */
const ARC_IDLE = 20
const ARC_FULL = 78

/** 0~255 색 성분 */
export interface Rgb {
  r: number
  g: number
  b: number
}

/** 로딩 계기판 색: 가속 표시 등 주색 #8b0000(다크 레드), 보조색 깊은 진홍 #3a0000 */
export const KAO_PRIMARY: Rgb = { r: 0x8b, g: 0x00, b: 0x00 }
export const KAO_SECONDARY: Rgb = { r: 0x3a, g: 0x00, b: 0x00 }

export type DrivingMode = 'Default' | 'Eco' | 'Sport' | 'Autonomous'

/** 계기판에 넣을 값 한 벌 */
export interface DrivingUiFrame {
  speedValue: number
  speedControl: number
  arcValue: number
  navArrowControl: number
  gear: string
  drivingMode: DrivingMode
  weatherTrigger: boolean
  /** 가속 페달을 밟고 있는지(뷰 모델 AcceleratingVM.pressBoolean) */
  pressBoolean: boolean
}

// 0~1로 자릅니다. NaN·무한대는 0으로 봅니다.
const clamp01 = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

/**
 * 로딩 진행률(0~1)을 계기판 값으로 바꿉니다. 진행될수록 속도와 호(arc)가 차오르고, 끝나면(finished) 속도를 끝까지 올리고
 * 페달을 뗍니다(마무리 동작은 플레이어가 confirmed 트리거로 냅니다).
 */
export function drivingUiFrame(progress: number, finished = false): DrivingUiFrame {
  const ratio = finished ? 1 : clamp01(progress)
  const speed = Math.round(ratio * MAX_SPEED)
  return {
    speedValue: speed,
    speedControl: speed,
    arcValue: ARC_IDLE + ratio * (ARC_FULL - ARC_IDLE),
    navArrowControl: Math.round(ratio * 100),
    // 멈춰 있을 때만 중립(N), 움직이면 주행(D)
    gear: ratio === 0 && !finished ? 'N' : 'D',
    // Default만 primaryColor(다크 레드)가 그대로 보입니다. Sport·Eco·Autonomous는 파일이 자체 팔레트(주황 등)로 덮어씁니다.
    drivingMode: 'Default',
    weatherTrigger: false,
    pressBoolean: !finished,
  }
}
