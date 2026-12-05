import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, loginAs, test } from './fixtures'

/** 받은 스크립트 가운데 TensorFlow.js 조각('tfjs' 표식)이 있는지 */
async function loadedTfjs(page: Page) {
  const scripts = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => /\/_nuxt\/[\w.-]+\.js$/.test(name)),
  )
  for (const url of scripts) if ((await (await page.request.get(url)).text()).includes('tfjs')) return true
  return false
}

test('소개·관제 센터 화면은 TensorFlow.js를 받지 않습니다', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('load')
  expect(await loadedTfjs(page)).toBe(false)
  await loginAs(page, 'operator')
  await page.goto('/fleet')
  await page.waitForLoadState('load')
  expect(await loadedTfjs(page)).toBe(false)
})

test('탈것 화면의 AI 이상 징후 예측은 같은 사이트의 모델로 지표마다 30초 안 경고 가능성을 보여 줍니다', async ({ page }) => {
  test.setTimeout(90_000)
  await loginAs(page, 'operator')
  const external: string[] = []
  page.on('request', (request) => {
    if (!request.url().startsWith('http://localhost')) external.push(request.url())
  })
  await page.goto('/fleet/kao-0001')
  const panel = page.getByRole('region', { name: 'AI 이상 징후 예측' })
  await panel.scrollIntoViewIfNeeded()
  // 16초 흐름이 모이면 지표마다 확률과 판정이 나옵니다.
  await expect(panel.getByRole('listitem').first()).toContainText(/\d+%/, { timeout: 40_000 })
  await expect(panel.getByRole('listitem').first()).toContainText(/평소 흐름|곧 경고선 도달 예상/)
  expect(await loadedTfjs(page)).toBe(true)
  expect(external).toEqual([])
  const results = await new AxeBuilder({ page }).include('#anomaly-title').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(results.violations).toEqual([])
})
