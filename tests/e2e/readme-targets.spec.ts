import { expect, loginAs, test } from './fixtures'
import { readmeTargets as t } from './readme-targets'

/**
 * README 화면 촬영(pnpm screenshots)은 CI에서 돌지 않으므로, 촬영이 찾는 화면 요소가 지금 화면에 있는지만 빠르게 봅니다.
 * 실제 촬영(3D 모델·셰이더·실차 신호 대기)과 조작은 하지 않고 찾기만 확인합니다. 촬영은 데스크톱 크기로만 하므로 데스크톱에서만 봅니다.
 */
test.describe('README 촬영 대상', () => {
  test.skip(({ isMobile }) => isMobile, '촬영 대상 찾기는 데스크톱에서만 봅니다')

  test('소개·로그인 화면에 촬영 대상이 있습니다', async ({ page }) => {
    await page.goto('/')
    const miniature = t.miniature(page)
    await expect(miniature).toBeVisible()
    // 선택 단추는 꾸민 모양 아래 숨겨져 있을 수 있어, 보이는지 대신 하나 있는지 봅니다(촬영은 이것을 고름).
    await expect(t.miniatureMpv(miniature)).toHaveCount(1)
    await expect(t.miniatureSpec(miniature)).toBeVisible()

    await page.goto('/login')
    await expect(t.loginPanel(page)).toBeVisible()
  })

  test('관제 센터·탈것 상세에 촬영 대상이 있습니다', async ({ page }) => {
    await loginAs(page, 'operator')
    await page.goto('/fleet')
    await expect(t.fleetTracker(page)).toBeVisible()

    await page.goto('/fleet/kao-0002')
    const history = t.history(page)
    await expect(t.historyGraph(history)).toBeVisible({ timeout: 15_000 })
    await expect(t.historyHour(history)).toHaveCount(1)
    await expect(t.vehicleIssues(page)).toBeVisible()
    await expect(t.resetView(page)).toBeVisible()
  })
})
