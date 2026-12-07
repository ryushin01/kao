# 보안 정책

KAO는 가상 데이터로 돌아가는 관제 서비스(Nuxt SSR + Nitro API, Neon, 웹 푸시)입니다. 회원·등록번호·주행 기록은 모두 가상이며, 공개 데모에 실제 비밀값이나 유료 API 키는 없습니다.

## 지원 버전

가장 최신 릴리스(`main`)만 보안 수정을 받습니다.

## 취약점 제보

**공개 이슈나 PR에 취약점 내용을 쓰지 마세요.** 저장소의 **Security 탭 → Report a vulnerability**로 비공개 제보해 주세요(GitHub 비공개 취약점 제보). 문제가 나타나는 주소 또는 API, 재현 순서, 예상되는 영향을 적어 주면 확인이 빠릅니다.

## 보안 기준

- 응답 헤더(`nuxt.config.ts`의 `routeRules`): `Content-Security-Policy`(`frame-ancestors 'none'`, `base-uri 'self'`, `object-src 'none'`, `form-action 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`(카메라·마이크·위치·결제·USB 차단), `Cross-Origin-Opener-Policy: same-origin`. `X-Powered-By`는 서버 플러그인(`server/plugins/hide-powered-by.ts`)이 숨깁니다.
- 로그인: 비밀번호는 scrypt로 해시하고 비동기로 확인합니다. 없는 아이디도 같은 비용의 가짜 해시를 확인해 응답 시간으로 계정 유무를 알 수 없게 합니다.
- 세션(`server/utils/session.ts`): 쿠키는 `<무작위 토큰>.<서명>`, DB에는 토큰의 SHA-256만 둡니다. 서명이 틀린 쿠키는 DB를 묻지 않고 거절하고, 로그아웃하면 그 세션을 서버에서 지웁니다. 운영(DB를 붙인 Cloudflare Worker, Vercel 운영 환경)에 `SESSION_SECRET`이 없으면 누구나 아는 개발용 키로 서명하지 않도록 서버가 시작하지 않습니다(DB 없는 공개 데모만 개발용 키로 데모 계정을 엶). DB에 세션을 넣는 사이 연결이 끊기면 다른 인스턴스도 읽는 서명한 데모 세션(1시간)으로 바꿉니다.
- 로그인 시도 제한(`server/utils/login-guard.ts`): 15분 창에서 같은 아이디·주소 10번, 같은 주소 50번을 넘으면 429. 비밀번호 확인 전에 시도를 먼저 셉니다.
- 상태를 바꾸는 요청(`POST`·`DELETE`)은 `assertSameOrigin`으로 같은 출처만 받습니다. 원격 조치는 관제 요원(`operator`)만 보낼 수 있고, 회원은 자기 탈것만 봅니다(화면 접근 제어를 서버가 다시 확인).
- 실차 수신 API: 탈것 하나에 묶인 장치 토큰(DB에는 SHA-256만, `pnpm device add`) 또는 개발·시험용 공용 `INGEST_TOKEN`으로 인증합니다. 제조사 서버로 보내는 명령 웹훅에는 HMAC-SHA256 서명(`X-KAO-Signature`)과 시각(`X-KAO-Timestamp`)을 붙이고, https 주소만 쓰며 내부망 주소로는 보내지 않고 리다이렉트를 따르지 않습니다.
- 크론: `/api/cron/notify`는 `Authorization: Bearer $CRON_SECRET`을 시간 일정 비교(`timingSafeEqual`)로 확인합니다. `CRON_SECRET`은 앱 Worker·GitHub 저장소 비밀·크론 워커 비밀이 같아야 합니다.
- 비밀값: `SESSION_SECRET`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`, `INGEST_TOKEN`, `DATABASE_URL`은 Cloudflare Worker 비밀(`wrangler secret put`)로 두며 `NUXT_PUBLIC_*`·`runtimeConfig.public`에 넣지 않습니다. `.env*`는 커밋하지 않습니다. 공개 데모 Worker(`kao-ryushin01`)에는 크론 인증용 `CRON_SECRET` 말고는 이 비밀값을 넣지 않아 `SESSION_SECRET` 없이 기본 개발용 키로 서명하고 데모 계정(비밀번호 공개)만 열립니다. 실제 회원 데이터를 다루려면 비밀값을 먼저 넣습니다.
- 외부 요청 없음: 화면을 여는 데 외부 CDN·원격 지도·외부 API를 쓰지 않습니다(`tests/e2e/offline-network.spec.ts`가 확인).
- 오래된 기록 정리: 측정값·로그인 시도 하루, 조치·알림 기록 7일, 끝난 세션을 지웁니다(`server/utils/retention.ts`).
- 의존성: Dependabot이 보안·업데이트 PR을 올리고, 하위 의존성 경고는 `pnpm-workspace.yaml`의 `overrides`로 고친 버전을 강제합니다. Dependabot PR은 그대로 병합하지 않고 같은 변경을 다시 만들어 병합합니다.
