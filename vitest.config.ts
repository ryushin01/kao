import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

/** 로직 계층의 커버리지 기준(%) */
const LOGIC = { lines: 80, branches: 80, functions: 80, statements: 80 }

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url))

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@app': src('app'),
      '@pages': src('pages'),
      '@widgets': src('widgets'),
      '@features': src('features'),
      '@entities': src('entities'),
      '@shared': src('shared'),
      // Nuxt 가상 모듈: 테스트가 불러오지 않은 파일도 커버리지에서 변환되게 빈 모듈로 연결(src/shared/testing/nuxt-virtual.ts)
      '#imports': src('shared/testing/nuxt-virtual.ts'),
      '#components': src('shared/testing/nuxt-virtual.ts'),
    },
  },
  test: {
    environment: 'happy-dom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'workers/**/*.test.ts'],
    // pnpm test:coverage(CI는 pnpm check unit). 로직 계층은 80%, 전체는 도입할 때 잰 값(1.4.2) 아래로 내려가지 않게 막습니다.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,vue}', 'server/**/*.ts', 'workers/**/*.js'],
      exclude: ['**/*.test.ts', '**/*.stories.ts', 'src/shared/testing/**'],
      reporter: ['text-summary', 'json-summary', 'html'],
      thresholds: {
        // 전체 기준선: 1.4.2에서 잰 값을 내림한 것. 테스트가 늘면 올립니다(낮추지 않음).
        // (도입 전 66.18·60.66·64.58·65.19%, 크론·원격 조치·세션 요청·알림 주기 테스트를 더해 68.6·63.26·69.58·67.9%)
        lines: 68,
        branches: 63,
        functions: 69,
        statements: 67,
        // 시뮬레이션(시간의 순수 함수)
        'server/utils/sim/**': LOGIC,
        // 경고·위험 기준과 원격 조치 상태
        '{server/utils/fleet-specs.ts,server/utils/fleet.ts,server/utils/command.ts,src/features/remote-action/model/**}': LOGIC,
        // 세션·로그인 시도 제한·DB가 끊겼을 때의 대체 저장소
        '{server/utils/session.ts,server/utils/login-guard.ts,server/utils/password.ts,server/utils/store/resilient.ts}': LOGIC,
        // 크론 판정(5분 위험 알림·하루 한 번 기록 정리)
        '{workers/notify-cron/**,server/api/cron/**,server/utils/push.ts,server/utils/retention.ts}': LOGIC,
      },
    },
  },
})
