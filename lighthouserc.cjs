// Lighthouse CI: 소개 화면(/)이 네 범주(성능·접근성·권장 사항·검색 엔진 최적화) 모두 100점인지 봅니다(pnpm check lighthouse).
// 운영 빌드(.output)를 다시 쓰고, 결과는 저장소 안(.lighthouseci)에만 둡니다(--upload.target=filesystem, 외부로 올리지 않음).
// 측정값이 흔들리지 않게 세 번 재어 중간값으로 판정합니다. 기준은 깨끗한 CI 러너에서 잰 값입니다(부하가 큰 기기는 성능이 낮게 나옴).
const port = Number(process.env.LHCI_PORT ?? 3200)

module.exports = {
  ci: {
    collect: {
      startServerCommand: `node .output/server/index.mjs`,
      startServerReadyPattern: 'Listening on',
      url: [`http://localhost:${port}/`],
      numberOfRuns: 3,
      settings: {
        // 같은 브라우저(Playwright Chromium)를 GPU 없이 씁니다. 3D·Rive는 첫 화면에서 받지 않습니다.
        chromeFlags: '--headless=new --no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader',
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 1, aggregationMethod: 'median-run' }],
        'categories:accessibility': ['error', { minScore: 1, aggregationMethod: 'median-run' }],
        'categories:best-practices': ['error', { minScore: 1, aggregationMethod: 'median-run' }],
        'categories:seo': ['error', { minScore: 1, aggregationMethod: 'median-run' }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
}
