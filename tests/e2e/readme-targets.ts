import type { Locator, Page } from '@playwright/test'

/**
 * README 화면 촬영(readme.screenshots.ts)이 찾는 화면 요소입니다. 촬영은 CI에서 돌지 않아 화면이 바뀌어도 모르고 지나가므로
 * (이력 그래프 역할이 group에서 slider로 바뀐 뒤 촬영이 깨졌음), 같은 찾기를 readme-targets.spec.ts가 E2E에서 확인합니다.
 * 화면을 바꿔 이 검사가 깨지면 여기 찾기를 고치면 촬영도 함께 맞춰집니다.
 */
export const readmeTargets = {
  /** 소개 화면 블랙홀 셰이더가 뜨기 전 대체 배경 */
  shaderFallback: (page: Page) => page.locator('.event-horizon__fallback'),
  /** 소개 화면 미니어처 절 */
  miniature: (page: Page) => page.locator('section[aria-labelledby="miniature-title"]'),
  /** 미니어처 절의 MPV 분류 선택 */
  miniatureMpv: (miniature: Locator) => miniature.getByRole('radio', { name: /^MPV/ }),
  /** 미니어처 절에서 고른 모델 설명 */
  miniatureSpec: (miniature: Locator) => miniature.locator('.spec'),
  /** 로그인 화면 판 */
  loginPanel: (page: Page) => page.locator('main .hud-panel').first(),
  /** 관제 센터 지도 절 */
  fleetTracker: (page: Page) => page.locator('section.tracker').first(),
  /** 탈것 상세의 지표 이력 절 */
  history: (page: Page) => page.locator('section.history'),
  /** 지표 이력 그래프 */
  historyGraph: (history: Locator) => history.getByRole('slider', { name: /이력 그래프/ }),
  /** 지표 이력의 "최근 60분" 기간 선택 */
  historyHour: (history: Locator) => history.getByRole('radio', { name: '최근 60분' }),
  /** 탈것 상세의 이상 징후 절 */
  vehicleIssues: (page: Page) => page.locator('section.vehicle__issues'),
  /** 3D 턴테이블의 "처음 시점" 버튼 */
  resetView: (page: Page) => page.getByRole('button', { name: '처음 시점' }).first(),
}
