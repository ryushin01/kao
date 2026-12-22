import { fileURLToPath } from 'node:url'

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url))

/**
 * 파일 이름에 해시가 없는 정적 자산(3D 모델·지도·글꼴 조각·아이콘·로딩 화면 Rive 파일)의 캐시. 하루 동안은 다시 묻지 않고, 그 뒤 일주일은
 * 옛 파일을 바로 쓰면서 뒤에서 새로 받습니다. 바꾼 파일은 하루 안에 퍼지고, 급하면 파일 이름을 바꿉니다(개발 가이드).
 */
const STATIC_ASSET_CACHE = { headers: { 'cache-control': 'public, max-age=86400, stale-while-revalidate=604800' } }

/** 운영 주소. 공유 미리보기(og:image, og:url)는 절대 주소여야 합니다. */
const SITE_URL = 'https://kao-ryushin01.ryushin01.workers.dev'
/** Cloudflare Workers 빌드인지(`pnpm build:cf`). 이때만 소개 화면을 미리 그려 정적 파일로 냅니다(Worker CPU 시간 절약). */
const CLOUDFLARE = process.env.NITRO_PRESET === 'cloudflare_module'
const DESCRIPTION = '회원 탈것의 주행을 실시간으로 지켜보고, 문제가 생기면 원격으로 조치하는 관제 서비스'

export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  modules: ['@nuxt/eslint'],
  devtools: { enabled: false },
  // FSD 계층은 src/에 두고, Nuxt의 app/(라우트·진입점)은 src/를 다시 내보내기만 합니다.
  alias: {
    '@app': src('app'),
    '@pages': src('pages'),
    '@widgets': src('widgets'),
    '@features': src('features'),
    '@entities': src('entities'),
    '@shared': src('shared'),
  },
  // 컴포넌트·컴포저블은 자동 가져오기 대신 공개 API로 명시해서 가져옵니다.
  imports: { autoImport: false },
  // 링크가 보이기만 해도 그 화면 조각을 받아 실행하면(기본값) 소개 화면 첫 로딩의 주 스레드를 막아(관제 센터·로그인 조각),
  // 링크에 포인터를 올리거나 초점이 갔을 때 받습니다(누르기 전에는 받아 둠).
  experimental: { defaults: { nuxtLink: { prefetchOn: { visibility: false, interaction: true } } } },
  components: { dirs: [] },
  css: ['@app/styles/index.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'ko' },
      title: 'KAO — Kinetic Aero One',
      meta: [
        { name: 'description', content: DESCRIPTION },
        { name: 'theme-color', content: '#000000' },
        { name: 'color-scheme', content: 'dark' },
        { name: 'apple-mobile-web-app-title', content: 'KAO' },
        // 카카오톡·슬랙·X 등의 링크 미리보기
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'KAO' },
        { property: 'og:locale', content: 'ko_KR' },
        { property: 'og:title', content: 'KAO — 돌이킬 수 없는 지점에 닿기 전에' },
        { property: 'og:description', content: DESCRIPTION },
        { property: 'og:url', content: SITE_URL },
        { property: 'og:image', content: `${SITE_URL}/og-image.jpg` },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:image:alt', content: '붉은 강착 원반이 도는 블랙홀 앞에 "돌이킬 수 없는 지점에 닿기 전에" 제목이 있는 KAO 첫 화면' },
        { name: 'twitter:card', content: 'summary_large_image' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        // 홈 화면에 추가한 웹 앱(iPhone은 이때만 웹 푸시를 받음)
        { rel: 'manifest', href: '/manifest.webmanifest' },
      ],
    },
  },
  /**
   * 보안 헤더(모든 응답). 원격 조치·로그아웃 버튼이 있는 화면을 다른 사이트가 겹쳐 띄우지 못하게(클릭재킹) 하고,
   * MIME 추측·리퍼러·쓰지 않는 기기 권한을 막습니다. Nuxt가 설정 스크립트를 인라인으로 넣어 script-src까지 막는 CSP는 쓰지 않습니다.
   */
  routeRules: {
    '/**': {
      headers: {
        'content-security-policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
        'x-frame-options': 'DENY',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
        'cross-origin-opener-policy': 'same-origin',
        // 한 번 HTTPS로 온 브라우저는 1년 동안 HTTP로 접속하지 않습니다(중간자가 HTTP로 끼어드는 것을 막음).
        'strict-transport-security': 'max-age=31536000; includeSubDomains',
      },
    },
    // 소개 화면은 세션과 상관없는 공개 화면이라 빌드 때 그려 둡니다. 서버 렌더링은 요청당 CPU 10ms(Workers 무료 한도)를 넘기 쉽습니다.
    ...(CLOUDFLARE ? { '/': { prerender: true } } : {}),
    '/models/**': STATIC_ASSET_CACHE,
    '/maps/**': STATIC_ASSET_CACHE,
    '/fonts/**': STATIC_ASSET_CACHE,
    '/rive/**': STATIC_ASSET_CACHE,
    '/favicon.svg': STATIC_ASSET_CACHE,
    '/favicon.ico': STATIC_ASSET_CACHE,
    '/apple-touch-icon.png': STATIC_ASSET_CACHE,
    '/icon-192.png': STATIC_ASSET_CACHE,
    '/icon-512.png': STATIC_ASSET_CACHE,
    '/icon-maskable-512.png': STATIC_ASSET_CACHE,
    '/badge-96.png': STATIC_ASSET_CACHE,
    '/og-image.jpg': STATIC_ASSET_CACHE,
  },
  hooks: {
    // 로딩 화면의 Rive 조각(런타임 포함)은 첫 로딩에서 받지 않습니다. Nuxt가 거는 prefetch 링크도 빼고,
    // 첫 화면을 다 받고 한가할 때 앱이 직접 받습니다(src/widgets/route-loader/lib/preload.ts).
    // 그래프의 ECharts 조각(LineChartCanvas)도 마운트한 뒤에 받으므로 prefetch를 걸지 않습니다.
    'build:manifest': (manifest) => {
      const isLazyOnly = (key: string) => key.includes('widgets/route-loader/lib/rive-player') || key.includes('shared/ui/line-chart/LineChartCanvas')
      // Nuxt 4.7부터 진입점뿐 아니라 서버에서 그린 컴포넌트의 동적 가져오기도 prefetch로 걸리므로 모든 조각에서 뺍니다.
      for (const chunk of Object.values(manifest)) {
        chunk.dynamicImports = chunk.dynamicImports?.filter((key) => !isLazyOnly(key))
      }
    },
  },
  eslint: { config: { stylistic: false } },
  typescript: {
    strict: true,
    // 앱에서 아직 가져오지 않은 파일(테스트, 픽스처, 스토리)도 타입 검사에 넣습니다.
    tsConfig: { include: ['../src/**/*', '../tests/**/*'] },
  },
  nitro: {
    // 서버 코드는 모두 명시적으로 가져옵니다.
    imports: false,
    // Workers 번들에서 풀 수 없는 선택 의존성은 빈 모듈로 대신합니다(server/stubs/empty.mjs).
    alias: CLOUDFLARE ? { kerberos: src('../server/stubs/empty.mjs') } : {},
    // Cloudflare Workers 배포(`pnpm build:cf`가 NITRO_PRESET=cloudflare_module로 빌드). 다른 빌드(로컬·E2E)는 Node 서버 그대로입니다.
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
      wrangler: {
        name: 'kao-ryushin01',
        // 공개 데모: DATABASE_URL 없이 메모리 저장소(데모 계정·시간 기반 시뮬레이션)로 돕니다. 비밀값은 넣지 않습니다.
        vars: { CLOUDFLARE: '1' },
        observability: { enabled: true },
      },
    },
  },
})
