import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

/** Rive 로딩 화면 파일과 런타임 WASM */
const isRiveRequest = (url: string) => /\/rive\/driving-ui\.riv$|\/_nuxt\/rive\.[\w-]+\.wasm$/.test(url)

type NuxtHooksWindow = Window & { useNuxtApp?: () => { callHook: (name: string) => Promise<unknown> } }

/**
 * 화면 이동의 로딩 훅을 직접 부릅니다. 실제 이동 시간은 기기 부하·캐시(세션 조회, 미리 받은 화면 조각)에 따라
 * 300ms 안팎을 오가므로, 이동이 길어진 상황을 훅으로 만듭니다(실제 이동은 배포 뒤 운영에서 확인).
 */
const loadingHook = (page: Page, name: 'page:loading:start' | 'page:loading:end') =>
  page.evaluate((hook) => (window as NuxtHooksWindow).useNuxtApp?.().callHook(hook), name)

/** 화면을 쓰기 시작하면(포인터를 움직이면) 한가할 때 Rive 파일을 받습니다. 다 받을 때까지 기다립니다. */
async function riveLoaded(page: Page) {
  await page.mouse.move(10, 10)
  await page.mouse.move(40, 40)
  // .riv 파일과 런타임 WASM을 둘 다 받은 뒤에 읽기가 시작되므로 둘 다 기다립니다(.riv만 보면 WASM을 읽는 중에 다음 단계로 넘어갔음).
  await page.waitForFunction(
    () => {
      const names = performance.getEntriesByType('resource').map((entry) => entry.name)
      // WASM 파일 이름에는 빌드마다 바뀌는 해시가 붙으므로 정규식으로 찾습니다.
      return names.some((name) => name.endsWith('/rive/driving-ui.riv')) && names.some((name) => /\/_nuxt\/rive\.[\w-]+\.wasm$/.test(name))
    },
    null,
    { timeout: 30_000 },
  )
  await mainThreadSettled(page)
}

/**
 * 받은 Rive 런타임(WASM)과 파일을 읽는 동안(GPU 없는 CI에서는 CPU로 몇 초) 화면의 메인 스레드가 멈춥니다. 그때 로딩 훅을
 * 부르면 300ms 타이머도 화면 검사도 돌지 못해 시간 초과가 납니다(CI에서 7초 뒤에야 계기판이 보였음). 100ms 타이머가 제때
 * (200ms 안에) 다섯 번 이어 돌 때까지 기다립니다.
 */
async function mainThreadSettled(page: Page) {
  const responsive = () =>
    page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          let rounds = 0
          const check = (scheduledAt: number) => {
            if (performance.now() - scheduledAt > 200) return resolve(false)
            rounds += 1
            if (rounds === 5) return resolve(true)
            const next = performance.now()
            setTimeout(() => check(next), 100)
          }
          const first = performance.now()
          setTimeout(() => check(first), 100)
        }),
    )
  await expect.poll(responsive, { timeout: 30_000 }).toBe(true)
}

test.describe('화면 이동 로딩 화면', () => {
  // fixtures.ts는 다른 검사를 위해 Rive 파일을 막습니다. 여기서는 실제 파일을 받습니다.
  test.beforeEach(async ({ page }) => {
    await page.unroute('**/rive/*.riv')
  })

  test('첫 로딩에서는 Rive 파일과 런타임을 받지 않고, 화면을 쓰기 시작하면 한가할 때 미리 받습니다', async ({ page }) => {
    const response = await page.goto('/')
    const html = await response!.text()
    // 첫 HTML은 Rive 조각을 미리 받으라고(preload·prefetch) 걸지 않습니다.
    expect(html).not.toMatch(/driving-ui\.riv|rive\.[\w-]+\.wasm/)
    expect(html.match(/<link rel="prefetch"[^>]*>/g) ?? []).toEqual([])
    // 사용자가 화면을 쓰기 전에는 받지 않습니다(아무것도 하지 않으면 첫 화면을 다 받고 15초 뒤).
    await page.waitForTimeout(3000)
    const movedAt = await page.evaluate(() => performance.now())
    // 포인터를 움직이면 한가할 때 .riv와 런타임 WASM을 받습니다.
    await riveLoaded(page)
    await expect
      .poll(() => page.evaluate(() => performance.getEntriesByType('resource').some((entry) => /\/_nuxt\/rive\.[\w-]+\.wasm$/.test(entry.name))))
      .toBe(true)
    const timing = await page.evaluate(() => {
      const [navigation] = performance.getEntriesByType('navigation')
      const loadEnd = navigation && 'loadEventEnd' in navigation && typeof navigation.loadEventEnd === 'number' ? navigation.loadEventEnd : 0
      const starts = performance
        .getEntriesByType('resource')
        .filter((entry) => /\/rive\/driving-ui\.riv$|\/_nuxt\/rive\.[\w-]+\.wasm$/.test(entry.name))
        .map((entry) => entry.startTime)
      return { loadEnd, starts }
    })
    expect(timing.loadEnd).toBeGreaterThan(0)
    // 부하가 큰 기기에서는 화면을 연 뒤 하이드레이션을 기다리다 15초가 먼저 지날 수 있어, 둘 중 이른 때를 기준으로 봅니다.
    const earliest = Math.min(movedAt, timing.loadEnd + 15_000) - 100
    for (const start of timing.starts) expect(start).toBeGreaterThanOrEqual(earliest)
  })

  test('데이터 절약 모드에서는 Rive를 받지 않고 CSS 로딩 표시로 대신합니다', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true })
    })
    const requested: string[] = []
    page.on('request', (request) => {
      if (isRiveRequest(request.url())) requested.push(request.url())
    })
    await page.goto('/')
    await page.mouse.move(10, 10)
    await page.mouse.move(40, 40)
    await page.waitForTimeout(4000)
    expect(requested).toEqual([])

    await loadingHook(page, 'page:loading:start')
    await expect(page.getByRole('status').filter({ hasText: '화면을 불러오는 중' })).toBeVisible()
    await expect(page.locator('.route-loader__fallback')).toBeVisible()
    await loadingHook(page, 'page:loading:end')
    await expect(page.locator('.route-loader__backdrop')).toHaveCount(0)
  })

  test.describe('움직임 허용', () => {
    test.use({ reducedMotion: 'no-preference' })

    test('이동이 300ms를 넘으면 Rive 계기판과 "화면을 불러오는 중"을 보이고, 초점은 그대로 두며 끝나면 사라집니다', async ({ page }) => {
      test.setTimeout(90_000)
      await page.goto('/')
      await riveLoaded(page)
      const link = page.getByRole('link', { name: '로그인', exact: true }).first()
      await link.focus()
      await loadingHook(page, 'page:loading:start')

      const status = page.getByRole('status').filter({ hasText: '화면을 불러오는 중' })
      // GPU 없는 CI에서는 받은 Rive 파일을 CPU로 읽느라 메인 스레드가 몇 초 멈출 수 있어(그동안 300ms 타이머가 돌지 못함),
      // 기본 5초 대신 계기판과 같은 15초를 기다립니다. 300ms 기준 자체는 단위 테스트와 아래 "300ms 안" 검사가 봅니다.
      await expect(status).toBeVisible({ timeout: 15_000 })
      const canvas = page.locator('.route-loader__canvas')
      await expect(canvas).toHaveAttribute('aria-hidden', 'true')
      await expect(canvas).toHaveClass(/route-loader__canvas--ready/, { timeout: 15_000 })
      // 로딩 화면은 초점을 가져가지 않습니다.
      // (창 자체의 초점과 상관없이 문서의 초점 요소를 봅니다. 검사 브라우저를 여럿 띄우면 창이 비활성일 수 있음)
      expect(await link.evaluate((element) => element === document.activeElement)).toBe(true)

      const results = await new AxeBuilder({ page }).include('.route-loader').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
      expect(results.violations.map((v) => v.id)).toEqual([])

      await loadingHook(page, 'page:loading:end')
      await expect(page.locator('.route-loader__backdrop')).toHaveCount(0)
      await expect(page.getByRole('status').filter({ hasText: '화면을 불러오는 중' })).toHaveCount(0)
      expect(await link.evaluate((element) => element === document.activeElement)).toBe(true)
    })

    test('두 번째 이동부터도 Rive 계기판을 다시 그립니다(읽어 둔 파일을 다시 씀)', async ({ page }) => {
      test.setTimeout(90_000)
      await page.goto('/')
      await riveLoaded(page)
      const canvas = page.locator('.route-loader__canvas')
      for (let round = 0; round < 2; round += 1) {
        await loadingHook(page, 'page:loading:start')
        await expect(canvas).toHaveClass(/route-loader__canvas--ready/, { timeout: 15_000 })
        await expect(page.locator('.route-loader__fallback')).toHaveCount(0)
        await loadingHook(page, 'page:loading:end')
        await expect(page.locator('.route-loader__backdrop')).toHaveCount(0)
      }
    })

    test('300ms 안에 끝나는 이동은 로딩 화면을 띄우지 않습니다', async ({ page }) => {
      await page.goto('/')
      // 로딩 훅을 100ms 간격으로 부릅니다(타이머 순서가 같아 부하가 커도 결과가 같음).
      const shown = await page.evaluate(async () => {
        const app = (window as NuxtHooksWindow).useNuxtApp?.()
        let seen = false
        const observer = new MutationObserver(() => {
          if (document.querySelector('.route-loader__backdrop')) seen = true
        })
        observer.observe(document.body, { childList: true, subtree: true })
        await app?.callHook('page:loading:start')
        await new Promise((resolve) => setTimeout(resolve, 100))
        await app?.callHook('page:loading:end')
        await new Promise((resolve) => setTimeout(resolve, 600))
        observer.disconnect()
        return seen
      })
      expect(shown).toBe(false)
    })
  })

  test('동작 줄이기에서는 멈춘 한 장면만 보여 줍니다', async ({ page }) => {
    test.setTimeout(90_000)
    await page.goto('/')
    await riveLoaded(page)
    await loadingHook(page, 'page:loading:start')
    const canvas = page.locator('.route-loader__canvas')
    await expect(canvas).toHaveClass(/route-loader__canvas--ready/, { timeout: 15_000 })
    await expect(page.locator('.route-loader')).toHaveClass(/route-loader--still/)
    // 그린 장면이 있고(빈 캔버스가 아님), 시간이 지나도 바뀌지 않습니다.
    const frames = await canvas.evaluate(
      (element: HTMLCanvasElement) =>
        new Promise<[string, string, string]>((resolve) => {
          const blank = document.createElement('canvas')
          blank.width = element.width
          blank.height = element.height
          const first = element.toDataURL()
          setTimeout(() => resolve([first, element.toDataURL(), blank.toDataURL()]), 700)
        }),
    )
    expect(frames[0]).not.toBe(frames[2])
    expect(frames[1]).toBe(frames[0])
  })
})
