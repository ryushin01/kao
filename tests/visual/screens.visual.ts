import type { Locator, Page, PageAssertionsToHaveScreenshotOptions } from '@playwright/test'
import { expect, loginAs, test } from '../e2e/fixtures'

/**
 * 시각 회귀: 주요 화면을 기준 이미지와 견줍니다(데스크톱·모바일 프로젝트). 기준 이미지는 Linux CI가 만든 것이고
 * (글꼴 렌더링이 운영체제마다 달라 macOS에서는 돌리지 않음, playwright.config.ts), 화면을 바꿨으면 CI가 올린 결과물의
 * 새 이미지로 바꿉니다(docs/development.md#시각-회귀).
 *
 * 움직이는 것은 멈추거나 가립니다: 동작 줄이기·CSS 애니메이션 끔(fixtures.ts, toHaveScreenshot의 animations), three.js·Rive·
 * 블랙홀 배경 캔버스와 ECharts는 가리고, 시뮬레이션이 바꾸는 값(시계·속도·지표·건수·시각)도 가립니다. 지표 값이 바뀌어도
 * 줄이 바뀌지 않도록 화면 위쪽(보이는 영역)만 찍습니다.
 */
// GPU 없는 CI는 3D 장면을 CPU로 그려, 화면이 두 번 이어 같게 찍힐 때까지(안정) 오래 걸릴 수 있습니다.
const SHOT: PageAssertionsToHaveScreenshotOptions = { animations: 'disabled', caret: 'hide', timeout: 15_000, stylePath: 'tests/visual/screenshot.css' }

const LIVE = [
  'canvas',
  'time',
  '.tabular',
  '.site-header__clock',
  '.echarts-host',
  // 관제 센터·탈것 화면의 실시간 요약(건수·상태), 지도 위 탈것 이름표, 탈것 상태 줄, 상태 배지, 지표 읽기
  'main dd',
  '.tracker__labels',
  '.vehicle__state',
  '.status-badge',
  '.metric',
  // 탈것 화면의 문제 목록(시뮬레이션 시각에 따라 문제가 생기고 사라짐)
  '.vehicle__issues',
]

function masks(page: Page): Locator[] {
  return LIVE.map((selector) => page.locator(selector))
}

/** 실시간 스트림을 끊어 서버가 그린 상태에서 멈춥니다(0.5초마다 바뀌는 값·위치가 찍히지 않게). */
async function freezeLive(page: Page) {
  await page.route('**/api/fleet/stream**', (route) => route.abort())
}

async function settle(page: Page) {
  // 화면 글자 조각(첫 화면 뒤에 붙는 나머지 글자 포함)을 다 읽은 뒤 찍습니다.
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.mouse.move(0, 0)
}

test.describe('주요 화면', () => {
  test('소개', async ({ page }) => {
    await page.goto('/')
    await settle(page)
    await expect(page).toHaveScreenshot('home.png', { ...SHOT, mask: masks(page) })
  })

  test('로그인', async ({ page }) => {
    await page.goto('/login')
    await settle(page)
    await expect(page).toHaveScreenshot('login.png', { ...SHOT, mask: masks(page), fullPage: true })
  })

  test('404', async ({ page }) => {
    await page.goto('/no-such-page')
    await settle(page)
    await expect(page).toHaveScreenshot('not-found.png', { ...SHOT, mask: masks(page) })
  })

  test('관제 센터(관제 요원)', async ({ page }) => {
    await freezeLive(page)
    await loginAs(page, 'operator')
    await page.goto('/fleet')
    await expect(page.getByRole('heading', { level: 1, name: '관제 센터' })).toBeVisible()
    await settle(page)
    await expect(page).toHaveScreenshot('fleet.png', { ...SHOT, mask: masks(page) })
  })

  test('탈것 상세(회원)', async ({ page }) => {
    await freezeLive(page)
    await loginAs(page, 'member03')
    await page.goto('/fleet/kao-0003')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await settle(page)
    await expect(page).toHaveScreenshot('vehicle.png', { ...SHOT, mask: masks(page) })
  })
})
