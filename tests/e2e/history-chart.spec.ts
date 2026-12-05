import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, loginAs, test } from './fixtures'

/** 받은 스크립트 가운데 ECharts 본체(인스턴스 표시 속성 `_echarts_instance_`)가 든 것이 있는지 */
async function loadedECharts(page: Page) {
  const scripts = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => /\/_nuxt\/[\w.-]+\.js$/.test(name)),
  )
  for (const url of scripts) {
    const body = await (await page.request.get(url)).text()
    if (body.includes('_echarts_instance_')) return true
  }
  return false
}

test('소개·로그인 화면은 ECharts를 받지 않습니다(그래프가 있는 화면에서만 받음)', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('load')
  expect(await loadedECharts(page)).toBe(false)
  await page.goto('/login')
  await page.waitForLoadState('load')
  expect(await loadedECharts(page)).toBe(false)
})

test('지표 이력 그래프를 ECharts로 그리고, 같은 데이터를 표로도 보여 주며 키보드로 값을 읽습니다', async ({ page }) => {
  test.setTimeout(90_000)
  await loginAs(page, 'operator')
  await page.goto('/fleet/kao-0001')
  const history = page.locator('section.history')
  await history.scrollIntoViewIfNeeded()

  // ECharts aria가 그래프에 요약 문장을 붙입니다.
  const graph = history.getByRole('img', { name: /이력 그래프\. .*부터 .*까지, 최저 .*, 최고 .*, 마지막/ })
  await expect(graph).toBeVisible({ timeout: 30_000 })
  await expect(graph.locator('svg')).toBeVisible()
  expect(await loadedECharts(page)).toBe(true)

  // 표 대체: 그래프와 같은 점 수, 상태 글자
  const table = history.getByRole('table', { name: /기록 표/ })
  await expect(table.getByRole('columnheader', { name: '상태' })).toBeVisible()
  const rows = table.locator('tbody tr')
  await expect.poll(() => rows.count()).toBeGreaterThan(5)

  // 기준선 라벨(글자)이 그래프에 있습니다.
  await expect(graph.locator('svg')).toContainText('경고')
  await expect(graph.locator('svg')).toContainText('위험')

  // 기간을 바꾸면 새 데이터로 다시 그립니다(표의 첫 시각이 더 이른 때로 바뀜).
  const firstTime = () => table.locator('tbody tr').first().locator('time').getAttribute('datetime')
  const before = Date.parse((await firstTime()) ?? '')
  await history.getByRole('radio', { name: '최근 60분' }).check()
  await expect.poll(async () => Date.parse((await firstTime()) ?? ''), { timeout: 15_000 }).toBeLessThan(before - 20 * 60_000)

  // 키보드: End로 마지막 점의 툴팁과 읽기 문구
  const plot = history.getByRole('slider', { name: /이력 그래프/ })
  await plot.focus()
  await plot.press('End')
  await expect(history.locator('.chart__plot + [aria-live="polite"]')).toHaveText(/\d{2}:\d{2}:\d{2} .+ (정상|경고|위험)/)
  // ECharts 툴팁도 그 점의 값과 상태 글자를 보여 줍니다.
  await expect(history.locator('.echarts-host')).toContainText(/· (정상|경고|위험)/)

  const results = await new AxeBuilder({ page }).include('section.history').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
})
