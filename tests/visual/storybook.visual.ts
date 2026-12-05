import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

/**
 * Storybook 시각 회귀: `pnpm build-storybook`이 만든 storybook-static의 모든 스토리를 그 자리(#storybook-root)만 찍어
 * 기준 이미지와 견줍니다. 데스크톱 프로젝트에서만 돕니다(스토리는 화면 크기에 따라 달라지지 않음).
 * 서버는 playwright.config.ts가 띄우는 정적 서버(scripts/serve-static.mjs)입니다.
 */
const STORYBOOK = `http://localhost:${process.env.STORYBOOK_PORT ?? 6106}`

interface StoryIndex {
  entries: Record<string, { id: string; type: string; title: string; name: string }>
}

function stories() {
  try {
    const index: StoryIndex = JSON.parse(readFileSync('storybook-static/index.json', 'utf8'))
    return Object.values(index.entries).filter((entry) => entry.type === 'story')
  } catch {
    return []
  }
}

test.use({ reducedMotion: 'reduce' })

const list = stories()
test('Storybook을 먼저 만듭니다(pnpm build-storybook)', () => {
  expect(list.length, 'storybook-static/index.json의 스토리').toBeGreaterThan(0)
})

for (const story of list) {
  test(`${story.title} / ${story.name}`, async ({ page }) => {
    await page.goto(`${STORYBOOK}/iframe.html?id=${story.id}&viewMode=story`)
    const root = page.locator('#storybook-root')
    await expect(root).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    // ECharts·캔버스는 그리는 시점에 따라 픽셀이 달라 가립니다. 시각·속도 같은 숫자는 스토리가 고정값을 씁니다.
    await expect(root).toHaveScreenshot(`${story.id}.png`, {
      animations: 'disabled',
      caret: 'hide',
      stylePath: 'tests/visual/screenshot.css',
      mask: [page.locator('canvas, .echarts-host')],
    })
  })
}
