import { expect, loginAs, test } from './fixtures'

test.beforeEach(async ({ page }) => {
  await loginAs(page, 'operator')
})

test('관제 센터는 분류마다 한 대씩 7대를 실시간으로 받아 표와 카드로 보여 줍니다', async ({ page }) => {
  await page.goto('/fleet')
  await expect(page.getByRole('heading', { level: 1, name: '관제 센터' })).toBeVisible()
  await expect(page.getByRole('table', { name: '주행 위치 표' }).locator('tbody tr')).toHaveCount(7)
  // 전기자동차·SUV·MPV도 관제 지도의 실제 도로를 달립니다.
  const table = page.getByRole('table', { name: '주행 위치 표' })
  const runs: Array<[model: string, route: string]> = [
    ['Genesis Essentia Concept', '마포·원효대교 순환'],
    ['Renault Arkana', '용산공원 순환'],
    ['Toyota Alphard', '서울역·삼각지 순환'],
  ]
  for (const [model, route] of runs) {
    await expect(table.getByRole('row', { name: new RegExp(model) }).getByRole('cell', { name: route })).toBeVisible()
  }
  await expect(page.getByText('실시간 수신 중')).toBeVisible()
  await expect(page.getByRole('img', { name: /관제 지도/ })).toBeVisible()
  // 지도 데이터 출처(OpenStreetMap)는 지도 위에 링크로 보여 줍니다.
  await expect(page.getByRole('link', { name: '© OpenStreetMap 기여자' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
})

test('조치 대기열에서 원격 조치를 확인하고 보내면 조치 중을 거쳐 해결됩니다', async ({ page }) => {
  // 이 화면이 보낸 조치 요청 수(다른 시험이 같은 제목의 다른 탈것 문제에 보낸 기록과 섞이지 않게 요청으로 셈)
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/api\/vehicles\/[^/]+\/actions$/.test(new URL(request.url()).pathname)) sent.push(request.url())
  })
  await page.goto('/fleet')
  const queue = page.getByRole('region', { name: '조치 대기열' })
  const issue = queue.getByRole('article').first()
  // 시뮬레이션 문제는 시각에 따라 생기므로 열린 문제가 나올 때까지 기다립니다.
  await expect(issue.getByRole('list', { name: '원격 조치' })).toBeVisible({ timeout: 20_000 })
  const title = await issue.getByRole('heading', { level: 3 }).textContent()
  await issue.getByRole('list', { name: '원격 조치' }).getByRole('button').first().click()

  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '명령 보내기' }).dblclick()
  await expect(dialog).toBeHidden()

  // '명령을 보냈습니다' 알림은 카드 안에 있어, 조치가 빨리 끝나 카드가 사라지면 함께 사라집니다.
  // 그래서 여기서는 남는 조치 기록으로 확인하고, 알림 문구는 RemoteActionPanel 단위 테스트가 확인합니다.
  const log = page.getByRole('region', { name: '원격 조치 기록' })
  await expect(log.getByText(`${title}`).first()).toBeVisible({ timeout: 10_000 })
  await expect(log.getByText('완료').first()).toBeVisible({ timeout: 10_000 })
  // 두 번 눌러도 명령은 한 번만 보냅니다(같은 제목은 G80·알파드 앞왼쪽 타이어처럼 탈것마다 있을 수 있어 기록 문구로 세지 않음).
  expect(sent).toHaveLength(1)
})

test('고른 분류는 주소에 남아 새로 고쳐도 그대로입니다', async ({ page }) => {
  await page.goto('/fleet')
  await page
    .getByRole('group', { name: '분류' })
    .getByRole('radio', { name: /슈퍼바이크/ })
    .check({ force: true })
  await expect(page).toHaveURL(/\/fleet\?kind=superbike$/)
  await page.reload()
  await expect(page.getByRole('group', { name: '분류' }).getByRole('radio', { name: /슈퍼바이크/ })).toBeChecked()
  await expect(page.getByRole('region', { name: '등록 탈것' }).getByRole('article')).toHaveCount(1)
  // 전체로 돌리면 주소에서 사라지고, 모르는 값으로 들어오면 전체입니다.
  await page.getByRole('group', { name: '분류' }).getByRole('radio', { name: /전체/ }).check({ force: true })
  await expect(page).toHaveURL(/\/fleet$/)
  await page.goto('/fleet?kind=spaceship')
  await expect(page.getByRole('group', { name: '분류' }).getByRole('radio', { name: /전체/ })).toBeChecked()
})

test('분류 필터를 고르면 그 분류의 탈것만 보여 줍니다', async ({ page }) => {
  await page.goto('/fleet')
  const vehicles = page.getByRole('region', { name: '등록 탈것' })
  await expect(vehicles.getByRole('article')).toHaveCount(7)
  // 분류 필터에 일곱 분류가 모두 있습니다(분류마다 등록 탈것이 있음).
  await expect(page.getByRole('group', { name: '분류' }).getByRole('radio')).toHaveCount(8)
  await page
    .getByRole('group', { name: '분류' })
    .getByRole('radio', { name: /슈퍼바이크/ })
    .check({ force: true })
  await expect(vehicles.getByRole('article')).toHaveCount(1)
  await expect(vehicles.getByRole('heading', { level: 3 })).toHaveText('Ducati Panigale V4 S')
  await expect(vehicles.getByText('K-0003 · 슈퍼바이크')).toBeVisible()
})

test('카드 제목을 누르면 탈것 상세 화면으로 갑니다', async ({ page }) => {
  await page.goto('/fleet')
  // 고장이 나 조치 대기열에 오른 탈것은 같은 이름의 링크가 하나 더 생기므로, 등록 탈것 카드에서 찾습니다.
  await page.getByRole('region', { name: '등록 탈것' }).getByRole('link', { name: 'STRiDA LT' }).click()
  // CPU로 WebGL을 그리는 CI에서는 상세 화면으로 넘어가는 데 몇 초 걸립니다.
  await expect(page).toHaveURL(/\/fleet\/kao-0004$/, { timeout: 15_000 })
  await expect(page.getByRole('heading', { level: 1, name: 'STRiDA LT' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '실시간 지표' })).toBeVisible()
})

test.describe('동작 줄이기 설정', () => {
  test.use({ reducedMotion: 'reduce' })

  test('없는 탈것은 404 화면을 보여 주고, 애니메이션은 멈춘 상태로 시작합니다', async ({ page }) => {
    const response = await page.goto('/fleet/unknown')
    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('사건의 지평선 너머')
    await expect(page.getByRole('button', { name: '애니메이션 정지' })).toHaveAttribute('aria-pressed', 'true')
  })
})

test.describe('움직임이 켜진 상태', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('애니메이션 정지 버튼은 눌림 상태를 알립니다', async ({ page }) => {
    await page.goto('/')
    const toggle = page.getByRole('button', { name: '애니메이션 정지' })
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  })
})
