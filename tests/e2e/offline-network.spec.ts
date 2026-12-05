import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, loginAs, test, waitForHydration } from './fixtures'

/**
 * 인터넷 없이 로컬에서 띄운 서버: localhost 밖 요청을 모두 막고, DATABASE_URL 없이(메모리 저장소·데모 계정) 모든 화면과
 * 주요 상태(로그인, 따라가기, 지표 이력, 원격 조치, 조치 알림, 404)가 내용과 함께 뜨는지 봅니다. 서울 지도(public/maps/seoul.json)·
 * 3D 모델·Rive 파일·글꼴·아이콘은 저장소 안에 있고, 주행 상태는 서버의 시간 기반 시뮬레이션이 만듭니다.
 * (한 번 연 화면을 브라우저가 연결 없이 보여 주는 검사는 offline.spec.ts, Neon이 끊긴 배포본은 db-down.spec.ts)
 */
const isLocal = (url: URL) => url.hostname === 'localhost' || url.hostname === '127.0.0.1'

test.beforeEach(async ({ context }) => {
  // context.route는 웹 워커가 보내는 요청도 막습니다.
  await context.route(
    (url) => !isLocal(url),
    (route) => route.abort('internetdisconnected'),
  )
})

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']

/** 사이트 안 요청 실패·런타임 오류·사이트 밖으로 나간 요청을 모읍니다. allowStatus는 일부러 받는 오류 응답(404 화면)입니다. */
function watchNetwork(page: Page, allowStatus: (path: string, status: number) => boolean = () => false) {
  const errors: string[] = []
  const failed: string[] = []
  const external: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (/^https?:$/.test(url.protocol) && !isLocal(url)) external.push(url.href)
  })
  page.on('requestfailed', (request) => {
    const url = new URL(request.url())
    // 3D 모델·Rive 파일은 fixtures.ts가 일부러 막습니다. 화면을 옮길 때 끊은 요청도 ERR_ABORTED입니다.
    if (isLocal(url) && request.failure()?.errorText !== 'net::ERR_ABORTED' && !/\.(?:glb|riv)$/.test(url.pathname)) failed.push(url.pathname)
  })
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (isLocal(url) && response.status() >= 400 && !allowStatus(url.pathname, response.status())) failed.push(`${response.status()} ${url.pathname}`)
  })
  return {
    expectClean() {
      expect(failed, '사이트 안 요청 실패').toEqual([])
      expect(errors, '런타임 오류').toEqual([])
      expect(external, '사이트 밖으로 나간 요청').toEqual([])
    },
  }
}

async function expectNoAxeViolations(page: Page, include?: string) {
  const builder = new AxeBuilder({ page }).withTags(AXE_TAGS)
  const results = await (include ? builder.include(include) : builder).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}

const screens = [
  { path: '/', login: null, text: /KAO/ },
  { path: '/login', login: null, text: /데모 계정/ },
  { path: '/fleet', login: 'operator', text: /관제 센터/ },
  { path: '/fleet/kao-0003', login: 'operator', text: /Ducati/ },
  { path: '/fleet', login: 'member01', text: /Genesis G80/ },
  { path: '/fleet/kao-0002', login: 'member02', text: /지표 이력/ },
]

test.describe('모든 화면', () => {
  for (const { path, login, text } of screens) {
    test(`${path}(${login ?? '손님'}): 인터넷 없이도 내용이 보이고 axe 위반이 없습니다`, async ({ page }) => {
      // GPU 없는 CI는 관제 센터의 3D 지도를 CPU로 그려 오래 걸립니다.
      test.setTimeout(120_000)
      const network = watchNetwork(page)
      if (login) await loginAs(page, login)
      await page.goto(path)
      await expect(page.locator('h1')).toHaveCount(1)
      await expect(page.locator('main')).toContainText(text)
      await expectNoAxeViolations(page)
      network.expectClean()
    })
  }

  test('없는 화면·없는 탈것도 인터넷 없이 404 화면을 보여 줍니다', async ({ page }) => {
    test.setTimeout(120_000)
    const network = watchNetwork(page, (path, status) => status === 404 && /^\/(?:no-such-page|fleet\/unknown)$/.test(path))
    await loginAs(page, 'operator')
    for (const path of ['/no-such-page', '/fleet/unknown']) {
      const response = await page.goto(path)
      expect(response?.status()).toBe(404)
      await expect(page.getByRole('heading', { level: 1 })).toContainText('사건의 지평선 너머')
      await expectNoAxeViolations(page)
    }
    network.expectClean()
  })
})

test.describe('주요 상태', () => {
  test('데모 계정 버튼으로 로그인하고 로그아웃합니다', async ({ page }) => {
    test.setTimeout(120_000)
    const network = watchNetwork(page)
    await page.goto('/login')
    await page.getByRole('button', { name: /관제 요원/ }).click()
    // 로그인 뒤 화면 이동은 GPU 없는 CI에서 WebGL을 CPU로 그리느라 몇 초 걸릴 수 있습니다.
    await expect(page).toHaveURL(/\/fleet$/, { timeout: 15_000 })
    await expect(page.getByRole('heading', { level: 1, name: '관제 센터' })).toBeVisible()
    await waitForHydration(page)
    await page.getByRole('button', { name: '로그아웃' }).click()
    // 소개 화면으로 옮기는 것은 auth.spec.ts가 봅니다. 여기서는 서버 세션이 끝나 머리글이 손님 메뉴로 바뀌는지만 봅니다.
    await expect(page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '로그인' })).toBeVisible({ timeout: 15_000 })
    expect((await page.request.get('/api/fleet')).status()).toBe(401)
    network.expectClean()
  })

  test('관제 센터: 실시간 수신, 조치 알림, 따라가기, 원격 조치가 인터넷 없이 됩니다', async ({ page }) => {
    test.setTimeout(120_000)
    const network = watchNetwork(page)
    await loginAs(page, 'operator')
    await page.goto('/fleet')
    await expect(page.getByText('실시간 수신 중')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('table', { name: '주행 위치 표' }).locator('tbody tr')).toHaveCount(7)
    await expect(page.getByRole('img', { name: /관제 지도/ })).toBeVisible()

    // 따라가기: 카메라 시점을 탈것 하나로 바꿉니다.
    const follow = page.getByRole('group', { name: '카메라 시점' }).getByRole('radio').nth(1)
    await follow.check({ force: true })
    await expect(follow).toBeChecked()
    await expect(page.getByRole('img', { name: /관제 지도/ })).toBeVisible()

    // 조치 알림: 문제를 자주 내는 시뮬레이션이라 조치 대기열에 문제가 올라옵니다.
    const issue = page.getByRole('region', { name: '조치 대기열' }).getByRole('article').first()
    await expect(issue.getByRole('list', { name: '원격 조치' })).toBeVisible({ timeout: 20_000 })
    await expectNoAxeViolations(page)

    // 원격 조치: 확인 창을 거쳐 보내면 조치 기록에 남습니다.
    const title = await issue.getByRole('heading', { level: 3 }).textContent()
    await issue.getByRole('list', { name: '원격 조치' }).getByRole('button').first().click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toBeVisible()
    await expectNoAxeViolations(page, '[role="alertdialog"]')
    await dialog.getByRole('button', { name: '명령 보내기' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('region', { name: '원격 조치 기록' }).getByText(`${title}`).first()).toBeVisible({ timeout: 10_000 })
    await expectNoAxeViolations(page)
    network.expectClean()
  })

  test('탈것 상세: 지표 이력 그래프(ECharts)와 기록 표, 기간 바꾸기가 인터넷 없이 됩니다', async ({ page }) => {
    test.setTimeout(120_000)
    const network = watchNetwork(page)
    await loginAs(page, 'operator')
    await page.goto('/fleet/kao-0001')
    const history = page.locator('section.history')
    await history.scrollIntoViewIfNeeded()
    const graph = history.getByRole('img', { name: /이력 그래프\./ })
    await expect(graph).toBeVisible({ timeout: 15_000 })
    await expect(
      history
        .getByRole('table', { name: /기록 표/ })
        .locator('tbody tr')
        .first(),
    ).toBeVisible()
    await history.getByRole('radio', { name: '최근 60분' }).check({ force: true })
    await expect(history.getByRole('radio', { name: '최근 60분' })).toBeChecked()
    await expect(graph).toBeVisible()
    await expectNoAxeViolations(page)
    network.expectClean()
  })
})

test.describe('저장소 안의 파일', () => {
  test('서울 지도 자료는 외부 지도 서버가 아니라 사이트 안에서 받습니다', async ({ page }) => {
    const response = await page.request.get('/maps/seoul.json')
    expect(response.ok()).toBe(true)
    expect((await response.body()).byteLength).toBeGreaterThan(100_000)
  })

  test('글꼴(Kode Mono·KaoSans·Orbit)을 사이트 안에서 받아 씁니다', async ({ page }) => {
    const network = watchNetwork(page)
    await page.goto('/')
    const families = await page.evaluate(async () => {
      await document.fonts.ready
      return [...new Set([...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family.replaceAll('"', '')))]
    })
    expect(families).toEqual(expect.arrayContaining(['Kode Mono Variable', 'KaoSans', 'Orbit']))
    network.expectClean()
  })

  test('3D 모델(GLB)을 사이트 안에서 받습니다', async ({ page }) => {
    // 실제 모델은 CPU로 그리기 무거워 모델 하나만 쓰는 탈것 상세 화면에서 받는 것만 봅니다(그리는 것은 models.spec.ts).
    test.setTimeout(120_000)
    await page.unroute('**/models/*.glb')
    const network = watchNetwork(page)
    const models: number[] = []
    page.on('response', (response) => {
      if (response.url().endsWith('.glb')) models.push(response.status())
    })
    await loginAs(page, 'operator')
    await page.goto('/fleet/kao-0002')
    await expect.poll(() => models.length, { timeout: 60_000 }).toBeGreaterThan(0)
    expect(models.every((status) => status === 200)).toBe(true)
    network.expectClean()
  })

  test('로딩 화면의 Rive 파일과 런타임(WASM)을 사이트 안에서 받습니다', async ({ page }) => {
    test.setTimeout(90_000)
    await page.unroute('**/rive/*.riv')
    const network = watchNetwork(page)
    await page.goto('/')
    await page.mouse.move(10, 10)
    await page.mouse.move(40, 40)
    const riveFiles = () =>
      page.evaluate(
        () =>
          performance
            .getEntriesByType('resource')
            .map((entry) => new URL(entry.name).pathname)
            .filter((path) => /^\/rive\/driving-ui\.riv$|^\/_nuxt\/rive\.[\w-]+\.wasm$/.test(path)).length,
      )
    await expect.poll(riveFiles, { timeout: 30_000 }).toBe(2)
    network.expectClean()
  })
})
