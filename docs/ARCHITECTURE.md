# 아키텍처

Nuxt 4(Vue 3) SSR 화면과 Nitro API를 Cloudflare Worker(`kao-ryushin01`) 하나에 올립니다. 구현 메모는 `docs/DEVELOPMENT.md`, 배포는 `docs/DEPLOYMENT.md`, 실차 연동은 `docs/integration.md`, 결정의 배경은 `docs/adr/`에 있습니다.

## 구성

| 위치                   | 역할                                                                                         |
| :--------------------- | :------------------------------------------------------------------------------------------- |
| `app/`                 | Nuxt 라우트·진입점만 두고 `src/`를 다시 내보냄                                               |
| `src/`                 | Feature-Sliced Design v2.1: `app` → `pages` → `widgets` → `features` → `entities` → `shared` |
| `server/api/`          | Nitro API(로그인, 관제 프레임·스트림, 지표 이력, 원격 조치, 푸시 구독, 크론, 실차 수신)      |
| `server/utils/`        | 세션·로그인 제한, 시뮬레이션(`sim/`), 저장소(`store/`), 푸시, 실차 수신                      |
| `server/db/schema.sql` | Neon 스키마(DB를 쓸 때 `pnpm db:migrate`로 `scripts/migrate.mjs`가 적용)                     |
| `workers/notify-cron`  | Cloudflare Workers 크론(5분마다 `/api/cron/notify` 호출)                                     |
| `public/`              | 서울 지도(`maps/seoul.json`), 3D 모델, 글꼴, 서비스 워커(`sw.js`), 웹 앱 매니페스트          |

`src` 슬라이스는 공개 API(`index.ts`)로만 가져오고 별칭은 `@app`, `@pages`, `@widgets`, `@features`, `@entities`, `@shared`입니다. Nuxt 자동 가져오기는 끄고(`imports.autoImport: false`) 명시적으로 가져와 Storybook·Vitest에서 Nuxt 없이 그립니다. three.js를 쓰는 코드는 공개 API를 따로 둬(`@entities/vehicle/index.three`, `@shared/lib/three`) 필요 없는 화면에 붙지 않게 합니다. `pnpm lint:fsd`(Steiger)가 검사합니다.

## 데이터 흐름

```
시뮬레이션(시간의 순수 함수)  ┐
실차 측정값(30초 안이면 우선)  ├─▶ 프레임 ──▶ GET /api/fleet, SSE /api/fleet/stream ──▶ 관제 화면
저장된 조치·실측 문제(DB)      ┘
관제 요원 ──▶ POST /api/vehicles/:id/actions ──▶ remote_actions(DB) ──▶ 실차 명령(수신 API로 전달·응답)
```

- 시뮬레이션은 같은 시각이면 어느 인스턴스든 같은 결과를 냅니다(`server/utils/sim/engine.ts`). 사람과 차량이 바꾼 것만 DB에 저장합니다.
- 저장소는 `DATABASE_URL`이 있으면 Neon(`postgres.ts`), 없으면 메모리(`memory.ts`)입니다. Neon이 끊기면 데모 시뮬레이션·데모 로그인으로 대신하고 안내합니다(`resilient.ts`).
- 프레임은 0.5초마다 만들고 조치·실측 값은 인스턴스 메모리에 1.5초 기억합니다. SSE는 50초마다 닫고 브라우저(EventSource)가 1초 뒤 다시 연결합니다.

### 화면 쪽 공용 도구

- 3D 장면은 `useLazyScene`(`@shared/lib`)이 캔버스가 화면 가까이 올 때 WebGL을 확인하고 장면 조각을 동적 import로 받아 만듭니다(관제 지도·턴테이블).
- 3D 무대와 블랙홀 배경은 같은 그리기 반복(`createFrameLoop`)과 캔버스 감시(`observeCanvas`: 기기 배율·크기·화면 안팎·탭 숨김)를 씁니다(`src/shared/lib/canvas`).
- 한 번만 보내야 하는 요청(로그인·원격 조치)은 `useLockedRequest`, 문서·창 이벤트는 `useEventListener`, 로그아웃·세션 만료 때의 정리는 `useForgetSession`(`@entities/session`)이 맡습니다.
- 흐름별 순서는 [시퀀스 다이어그램](sequence-diagrams.md)에 있습니다.

## 권한

- 관제 요원(`operator`)은 모든 탈것과 원격 조치, 회원(`member01`~`07`)은 자기 탈것만 봅니다. 화면은 전역 라우트 미들웨어(`src/app/routes/auth-guard.ts`), API는 `requireUser`가 같은 규칙을 서버에서 다시 확인합니다.

## 오프라인

서비스 워커가 한 번 연 화면과 서울 지도·3D 모델·글꼴을 저장해 인터넷이 끊겨도 열고, 화면을 여는 데 외부 요청이 없습니다(`docs/DEVELOPMENT.md#오프라인`).

## 빌드와 배포

`pnpm build:cf`가 Nitro `cloudflare_module` 프리셋으로 빌드하고 `pnpm deploy:cf`가 `wrangler deploy`로 올립니다. 운영 DB를 쓸 때는 `pnpm db:migrate`(`scripts/migrate.mjs`: 스키마·데모 계정·오래된 기록 정리)를 따로 돌립니다. 검사는 `pnpm check`(`scripts/check.mjs`)로 모읍니다.
