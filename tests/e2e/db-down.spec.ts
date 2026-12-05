import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, waitForHydration } from './fixtures'

/**
 * 배포본에서 Neon이 끊긴 경우: DATABASE_URL은 있지만 닿을 수 없는 주소(.invalid는 DNS가 늘 실패)로 운영 빌드를 따로 띄웁니다.
 * 화면이 비지 않고 데모 시뮬레이션으로 대신하며 안내를 보여 주는지, 데모 계정으로 로그인해 관제 지도를 보는지 확인합니다.
 * (DB 없이 띄운 로컬 서버는 offline-network.spec.ts, 세션 규칙은 server/api/auth/db-down.test.ts)
 */
let server: ChildProcess | undefined
let origin = ''

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const address = probe.address()
      probe.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject(new Error('빈 포트를 찾지 못했습니다.'))))
    })
  })

test.beforeAll(async () => {
  const port = await freePort()
  origin = `http://localhost:${port}`
  server = spawn(process.execPath, ['.output/server/index.mjs'], {
    env: {
      ...process.env,
      PORT: String(port),
      NITRO_PORT: String(port),
      KAO_SIM_PROFILE: 'busy',
      DATABASE_URL: 'postgresql://kao:kao@kao-neon-down.invalid/kao',
    },
    stdio: 'ignore',
  })
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(`${origin}/login`)).status
        } catch {
          return 0
        }
      },
      { timeout: 30_000 },
    )
    .toBe(200)
})

test.afterAll(() => {
  server?.kill()
})

test.beforeEach(async ({ context }) => {
  await context.route(
    (url) => url.hostname !== 'localhost',
    (route) => route.abort('internetdisconnected'),
  )
})

const notice = '관제 DB에 연결할 수 없어 데모 시뮬레이션으로 보여 드립니다'

test('Neon이 끊기면 안내를 보여 주고, 데모 계정으로 로그인해 관제 지도와 탈것 화면을 봅니다', async ({ page }) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto(`${origin}/`)
  await expect(page.getByRole('status').filter({ hasText: notice })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: /돌이킬 수 없는 지점에/ })).toBeVisible()

  await page.goto(`${origin}/login`)
  await page.getByRole('button', { name: /관제 요원/ }).click()
  // 로그인 뒤 화면 이동은 GPU 없는 CI에서 WebGL을 CPU로 그리느라 몇 초 걸릴 수 있습니다.
  await expect(page).toHaveURL(/\/fleet$/, { timeout: 15_000 })
  await waitForHydration(page)
  await expect(page.getByRole('heading', { level: 1, name: '관제 센터' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: notice })).toBeVisible()
  await expect(page.getByText('실시간 수신 중')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('table', { name: '주행 위치 표' }).locator('tbody tr')).toHaveCount(7)
  await expect(page.getByRole('img', { name: /관제 지도/ })).toBeVisible()
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(results.violations.map((v) => v.id)).toEqual([])

  await page.goto(`${origin}/fleet/kao-0003`)
  await expect(page.getByRole('heading', { level: 1, name: /Ducati/ })).toBeVisible()
  await expect(page.locator('section.history').getByRole('img', { name: /이력 그래프\./ })).toBeVisible({ timeout: 15_000 })
  expect(errors).toEqual([])
})
