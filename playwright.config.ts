import { defineConfig, devices } from '@playwright/test'

// 다른 서버와 겹치면 E2E_PORT로 바꿉니다.
const PORT = Number(process.env.E2E_PORT ?? 3100)
const STORYBOOK_PORT = Number(process.env.STORYBOOK_PORT ?? 6106)
// 시각 회귀(tests/visual)는 VISUAL=1일 때만 넣습니다. 기준 이미지는 Linux CI가 만든 것이라 macOS 등에서는 글꼴 렌더링이 달라 맞지 않습니다.
const VISUAL = process.env.VISUAL === '1'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  // GitHub CI(4코어)와 같은 조건이 되도록 CI에서는 브라우저 2개만 동시에 띄웁니다.
  // GPU 없이 WebGL을 CPU로 그리므로, 코어가 많은 기기에서 더 띄우면 서로 느려져 시간 초과가 납니다.
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
    // 서비스 워커가 맡은 요청은 page.route로 가로챌 수 없어(3D 모델 막기 등) 기본은 막습니다. 오프라인 저장은 offline.spec.ts에서 켜고 검사합니다.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /live\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: /live\.spec\.ts/ },
    // 실차 연동 검사는 탈것 하나를 실차 신호로 바꿉니다. 아무 탈것의 시뮬레이션 문제를 고르는 다른 검사가 모두 끝난 뒤에 돕니다.
    { name: 'live', use: { ...devices['Desktop Chrome'] }, testMatch: /live\.spec\.ts/, dependencies: ['desktop', 'mobile'] },
    // README 화면 촬영(pnpm screenshots). 화면 파일을 덮어쓰므로 SCREENSHOTS=1일 때만 넣습니다.
    ...(process.env.SCREENSHOTS === '1'
      ? [{ name: 'screenshots', use: { ...devices['Desktop Chrome'] }, testMatch: /readme\.screenshots\.ts/ }]
      : []),
    ...(VISUAL
      ? [
          { name: 'visual-desktop', testDir: './tests/visual', testMatch: /\.visual\.ts$/, use: { ...devices['Desktop Chrome'] } },
          { name: 'visual-mobile', testDir: './tests/visual', testMatch: /screens\.visual\.ts$/, use: { ...devices['Pixel 7'] } },
        ]
      : []),
  ],
  // 기준 이미지는 운영체제 이름을 붙이지 않고 프로젝트마다 둡니다(Linux CI에서만 비교).
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002 } },
  // 프로덕션 빌드로 검사합니다.
  webServer: [
    {
      command: 'node .output/server/index.mjs',
      port: PORT,
      // 언제 열어도 조치할 문제가 있도록 문제를 자주 내는 시뮬레이션으로 띄웁니다.
      env: { PORT: String(PORT), NITRO_PORT: String(PORT), KAO_SIM_PROFILE: 'busy', INGEST_TOKEN: 'e2e-ingest-token' },
      reuseExistingServer: false,
    },
    ...(VISUAL ? [{ command: `node scripts/serve-static.mjs storybook-static ${STORYBOOK_PORT}`, port: STORYBOOK_PORT, reuseExistingServer: false }] : []),
  ],
})
