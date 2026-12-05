// CI와 같은 검사를 한 명령으로 돌립니다. CI(.github/workflows/ci.yml)도 이 스크립트의 단계를 부릅니다.
//
//   pnpm check                      모든 단계를 차례로(static → unit → build → size → e2e → lighthouse, Linux면 visual도)
//   pnpm check unit build           고른 단계만
//   pnpm check e2e --shard=1/2      단계 이름이 아닌 인자는 Playwright에 넘깁니다
//
// 단계
//   static      Prettier, ESLint·Stylelint, Steiger(FSD), nuxt typecheck
//   unit        Vitest + 커버리지 기준(vitest.config.ts). CI에서는 커버리지 표를 $GITHUB_STEP_SUMMARY에 씀
//   build       nuxt build, Storybook 빌드
//   size        size-limit 번들 예산(.size-limit.js)
//   e2e         Playwright E2E(데스크톱·모바일, 마지막 조각에서 실차 연동). axe 포함
//   visual      시각 회귀(VISUAL=1, Linux 기준 이미지. macOS에서는 건너뜀, 강제로 돌리려면 --force-visual)
//   lighthouse  Lighthouse CI(소개 화면 100점, 결과는 .lighthouseci에만)
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'

const STEPS = ['static', 'unit', 'build', 'size', 'e2e', 'visual', 'lighthouse']
const OWN_FLAGS = ['--force-visual']
// pnpm이 `--`를 넘기기도, 빼기도 하므로 단계 이름이 아닌 인자는 이 스크립트의 것(OWN_FLAGS)을 빼고 모두 Playwright에 넘깁니다.
const argv = process.argv.slice(2).filter((arg) => arg !== '--')
const names = argv.filter((arg) => !arg.startsWith('-'))
const flags = new Set(argv.filter((arg) => OWN_FLAGS.includes(arg)))
const extra = argv.filter((arg) => arg.startsWith('-') && !OWN_FLAGS.includes(arg))
const unknown = names.filter((name) => !STEPS.includes(name))
if (unknown.length > 0) {
  console.error(`모르는 단계: ${unknown.join(', ')} (가능: ${STEPS.join(', ')})`)
  process.exit(2)
}
const selected = names.length > 0 ? names : STEPS

function run(command, args, env = {}) {
  console.log(`\n$ ${[command, ...args].join(' ')}`)
  const result = spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env } })
  if (result.status !== 0) {
    console.error(`\n실패: ${[command, ...args].join(' ')} (종료 코드 ${result.status ?? result.signal})`)
    process.exit(result.status ?? 1)
  }
}

const pnpm = (...args) => run('pnpm', args)
const exec = (args, env) => run('pnpm', ['exec', ...args], env)

/** Playwright가 받은 Chromium(Lighthouse도 같은 브라우저를 씀) */
function chromiumPath() {
  const require = createRequire(import.meta.url)
  return require('@playwright/test').chromium.executablePath()
}

function coverageSummary() {
  const file = 'coverage/coverage-summary.json'
  if (!process.env.GITHUB_STEP_SUMMARY || !existsSync(file)) return
  const summary = JSON.parse(readFileSync(file, 'utf8'))
  const cwd = `${process.cwd()}/`
  const row = (name, v) => `| ${name} | ${v.lines.pct}% | ${v.branches.pct}% | ${v.functions.pct}% | ${v.statements.pct}% |`
  const files = Object.entries(summary)
    .filter(([name]) => name !== 'total')
    .map(([name, v]) => [name.replace(cwd, ''), v])
    .sort((a, b) => a[1].lines.pct - b[1].lines.pct)
  const lines = [
    '## 커버리지',
    '',
    '| 범위 | 줄 | 분기 | 함수 | 문장 |',
    '| --- | ---: | ---: | ---: | ---: |',
    row('**전체**', summary.total),
    '',
    '<details><summary>파일별(줄 커버리지가 낮은 순)</summary>',
    '',
    '| 파일 | 줄 | 분기 | 함수 | 문장 |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...files.map(([name, v]) => row(`\`${name}\``, v)),
    '',
    '</details>',
    '',
  ]
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`)
}

/** 재어 본 점수(실행마다)를 콘솔과 CI 작업 요약에 적습니다. */
function lighthouseSummary(dir, label) {
  const file = `${dir}/manifest.json`
  if (!existsSync(file)) return
  const runs = JSON.parse(readFileSync(file, 'utf8'))
  const categories = ['performance', 'accessibility', 'best-practices', 'seo']
  const score = (value) => (typeof value === 'number' ? Math.round(value * 100) : '-')
  const lines = [
    `## Lighthouse(소개 화면, ${label})`,
    '',
    `| 실행 | ${categories.join(' | ')} |`,
    `| --- | ${categories.map(() => '---:').join(' | ')} |`,
    ...runs.map(
      (run, index) => `| ${index + 1}${run.isRepresentativeRun ? ' (대표)' : ''} | ${categories.map((key) => score(run.summary[key])).join(' | ')} |`,
    ),
    '',
  ]
  console.log(`\n${lines.join('\n')}`)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`)
}

const steps = {
  static() {
    pnpm('format:check')
    pnpm('lint')
    pnpm('lint:fsd')
    pnpm('typecheck')
  },
  unit() {
    // 커버리지 기준을 넘지 못하면 실패합니다. 표는 실패해도 남기도록 먼저 따로 돌리지 않고, 끝난 뒤(성공 시) 씁니다.
    const result = spawnSync('pnpm', ['exec', 'vitest', 'run', '--coverage'], { stdio: 'inherit' })
    coverageSummary()
    if (result.status !== 0) {
      console.error('\n실패: 단위 테스트 또는 커버리지 기준')
      process.exit(result.status ?? 1)
    }
  },
  build() {
    pnpm('build')
    run('pnpm', ['build-storybook', '--quiet'], { STORYBOOK_DISABLE_TELEMETRY: '1' })
  },
  size() {
    run('node', ['scripts/size-entries.mjs'])
    exec(['size-limit'])
  },
  e2e() {
    const shard = extra.find((arg) => arg.startsWith('--shard='))
    exec(['playwright', 'test', '--project=desktop', '--project=mobile', ...extra])
    // 실차 연동은 탈것 하나를 실차 신호로 바꾸므로 다른 검사가 끝난 뒤, 마지막 조각(또는 조각을 나누지 않았을 때)에서 돕니다.
    const [index, total] = (shard?.slice('--shard='.length) ?? '1/1').split('/')
    if (index === total) exec(['playwright', 'test', '--project=live', '--no-deps', ...extra.filter((arg) => !arg.startsWith('--shard='))])
  },
  visual() {
    if (process.platform !== 'linux' && !flags.has('--force-visual')) {
      console.log('\n시각 회귀: 기준 이미지가 Linux에서 만든 것이라 이 기기에서는 건너뜁니다(CI가 돌림, 강제로는 --force-visual).')
      return
    }
    exec(['playwright', 'test', '--project=visual-desktop', '--project=visual-mobile', ...extra], { VISUAL: '1' })
  },
  lighthouse() {
    const port = process.env.LHCI_PORT ?? '3200'
    rmSync('.lighthouseci', { recursive: true, force: true })
    const result = spawnSync('pnpm', ['exec', 'lhci', 'autorun', '--upload.target=filesystem'], {
      stdio: 'inherit',
      env: { ...process.env, CHROME_PATH: chromiumPath(), LHCI_PORT: port, PORT: port, NITRO_PORT: port },
    })
    lighthouseSummary('.lighthouseci/reports', '데스크톱, 판정')
    // 모바일(CPU 4배 느리게)은 재어 기록만 합니다(lighthouserc.cjs).
    const mobile = spawnSync('pnpm', ['exec', 'lhci', 'collect'], {
      stdio: 'inherit',
      env: { ...process.env, CHROME_PATH: chromiumPath(), LHCI_PORT: port, PORT: port, NITRO_PORT: port, LHCI_FORM: 'mobile' },
    })
    if (mobile.status === 0) {
      spawnSync('pnpm', ['exec', 'lhci', 'upload', '--target=filesystem', '--outputDir=.lighthouseci/mobile'], { stdio: 'inherit' })
      lighthouseSummary('.lighthouseci/mobile', '모바일, 기록만')
    }
    if (result.status !== 0) {
      console.error('\n실패: Lighthouse 기준(소개 화면 데스크톱 네 범주 100점)')
      process.exit(result.status ?? 1)
    }
  },
}

for (const name of selected) {
  console.log(`\n▶ ${name}`)
  steps[name]()
}
console.log(`\n통과: ${selected.join(', ')}`)
