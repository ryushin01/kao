# 배포

Cloudflare Worker `kao-ryushin01` 하나에 화면(Nuxt SSR)과 `/api`를 함께 올립니다. 2026-12-06 Vercel 팀이 무료 사용량을 넘겨 일시 중지되어(2027-01-05까지 402) Workers 무료 요금제로 옮겼습니다. 공개 데모는 DB 없이 메모리 저장소로 돌고, Neon(Postgres)은 `DATABASE_URL`을 넣을 때만 씁니다.

| 항목             | 값                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 운영 주소        | https://kao-ryushin01.ryushin01.workers.dev                                                                                                                                                                                                                                                                                                                                                                                          |
| 빌드             | `pnpm build:cf` = `NITRO_PRESET=cloudflare_module nuxt build`(Nitro가 `.output/server/wrangler.json`과 정적 자산 `.output/public`, 보안 헤더 `_headers`를 만듦). 다른 빌드(`pnpm build`, E2E)는 Node 서버                                                                                                                                                                                                                            |
| 배포             | `pnpm deploy:cf` = 빌드 뒤 `npx wrangler@4.161.0 deploy --config .output/server/wrangler.json`. `main` 병합 때 `.github/workflows/deploy.yml`이 저장소 시크릿 `CLOUDFLARE_API_TOKEN`(Workers 편집 권한)·`CLOUDFLARE_ACCOUNT_ID`로 돌림(없으면 무엇이 없는지 알리고 실패. GitHub `production` 환경은 `main`에서만 쓸 수 있음). 배포 뒤 `/`와 `/api/showroom`이 200인지 확인하고 아니면 실패. 이 Mac에서는 `wrangler login`(OAuth)으로 |
| 병합과 배포      | 병합하면 Deploy 워크플로가 배포합니다(`gh run list -w deploy.yml`). 다시 올리려면 Deploy를 `main`에서 수동 실행하거나(다른 브랜치를 고르면 건너뜀) `pnpm deploy:cf`                                                                                                                                                                                                                                                                  |
| 관제 스트림(SSE) | 50초마다 닫고 브라우저(EventSource)가 1초 뒤 다시 연결합니다. 스트림은 gzip(약 0.6 KB/초)이고, 1분 넘게 숨긴 탭은 스트림을 닫습니다([개발 가이드](DEVELOPMENT.md#실시간-스트림))                                                                                                                                                                                                                                                     |

## Workers 무료 요금제 한도

요청 하루 10만, **요청당 CPU 10ms**, 메모리 128MB, Worker 크기 64MiB, 정적 자산 파일 2만 개, 크론 트리거 계정당 5개입니다(공식 문서, 바뀔 수 있음). 넘으면 오류(1102 등)로 실패하지만 자동 과금은 없습니다.

- 2026-12-06 실제 배포에서 `wrangler tail`로 잰 CPU 시간(`cpuTime`): 정적 자산·미리 그린 `/`는 Worker를 거치지 않음, 서버 렌더링 화면(`/login` 등) 중앙값 약 9ms, `/api/fleet` 약 2ms, 로그인(scrypt) 약 46ms, 관제 스트림 50초 약 49ms, 새 인스턴스가 처음 뜰 때 100ms 넘는 값도 있습니다. 그런데도 30번씩 되풀이한 요청이 모두 200이었고 1102·1101·5xx는 없었습니다(한도를 넘는 요청이 바로 끊기지 않고 느슨하게 적용되는 것으로 보임). 한도를 엄격하게 적용하기 시작하면 로그인·스트림이 먼저 막힐 수 있어 `wrangler tail`로 지켜봅니다.
- Neon·`@neondatabase/serverless`는 `DATABASE_URL`이 있을 때만 불러옵니다. `web-push`는 푸시를 보낼 때만 불러옵니다.

## 되돌리는 방법

배포 뒤 문제가 생기면 고치기보다 먼저 이전 버전으로 돌립니다. 이 Mac(`wrangler login`됨)에서 합니다.

1. 최근 배포와 버전 ID를 봅니다.

   ```bash
   npx --yes wrangler@4.161.0 deployments list --name kao-ryushin01
   ```

2. 정상이던 버전으로 돌립니다. 버전 ID를 빼면 바로 앞에 올린 버전으로 돌아갑니다.

   ```bash
   npx --yes wrangler@4.161.0 rollback <버전 ID> --name kao-ryushin01 --message "<까닭>"
   ```

   화면으로 하려면 Cloudflare 대시보드 **Workers & Pages → `kao-ryushin01` → Deployments**에서 돌아갈 버전의 점 세 개 메뉴 → **Rollback**을 누릅니다.

3. `/`와 `/api/showroom`이 200인지 확인합니다([배포된 사이트 확인](#배포된-사이트-확인)).
4. 바로 이어서 문제 커밋을 `git revert`한 PR을 병합합니다. `main`에 문제 코드가 남아 있으면 다음 병합 때 다시 배포됩니다.

- **5분 알림 크론**(`kao-notify-cron`)은 다른 Worker라 함께 돌아가지 않습니다. 크론이 문제면 같은 명령을 `--name kao-notify-cron`으로 돌립니다.
- KV(`GATE`)의 값과 DB는 되돌리기로 바뀌지 않습니다. 비밀값이 다른 버전으로 돌아가면 확인을 한 번 더 묻습니다.
- 최근 버전 100개까지만 돌아갈 수 있습니다(Cloudflare 문서, 2026-12-25 확인).

## Vercel로 되돌리는 방법(2027-01-05 이후)

Vercel 팀의 일시 중지가 풀리면(2027-01-05) 서버 코드는 그대로라 같은 코드로 Vercel에 다시 올릴 수 있습니다. Cloudflare 전용 설정은 `NITRO_PRESET=cloudflare_module`일 때만 켜지므로 일반 `nuxt build`(Vercel이 자동으로 `vercel` 프리셋을 고름)에는 영향이 없습니다.

1. 마지막 Vercel 판은 태그 `v1.5.0`입니다(`git show v1.5.0:vercel.json`, `package.json`의 `vercel-build`, `nuxt.config.ts`의 `nitro.vercel.functions`는 `sin1`·`maxDuration: 60`·`supportsResponseStreaming: true`).
2. 새 브랜치에서 `vercel.json`(`{"git":{"deploymentEnabled":{"**":false,"main":true}}}`)과 `"vercel-build": "node scripts/migrate.mjs && nuxt build"` 스크립트를 되살리고, `nuxt.config.ts`의 `nitro`에 `vercel: { functions: { regions: ['sin1'], maxDuration: 60, supportsResponseStreaming: true } }`를 다시 더합니다.
3. Vercel 프로젝트 `kao`의 환경 변수(`DATABASE_URL`·`SESSION_SECRET` 등)는 지우지 않았으므로 그대로 쓰입니다. `main`에 병합하면 배포됩니다(Hobby 하루 100회 한도 주의).
4. 주소(`SITE_URL`, README, 문서, 크론 `SITE_URL`)를 `https://kao-ryushin01.vercel.app`으로 되돌리고 크론 워커를 다시 배포합니다.
5. Cloudflare Worker를 내리려면 `npx wrangler@4.161.0 delete --name kao-ryushin01`입니다.

## 서버리스에서 상태를 다루는 방법

요청마다 다른 인스턴스가 응답할 수 있어 서버 메모리에 상태를 두지 않습니다.

- **시뮬레이션은 시간의 순수 함수**입니다(`server/utils/sim/engine.ts`). 같은 시각이면 어느 인스턴스든 같은 위치·지표·문제를 냅니다.
- **사람과 차량이 바꾸는 것만 DB에 저장**합니다: 원격 조치와 실차 명령 응답(`remote_actions`), 실측 문제(`live_issues`), 실차 측정값·GPS(`telemetry_readings`), 실차 장치(`devices`, 토큰은 SHA-256만), 계정, 로그인 세션(`sessions`, 세션 토큰은 SHA-256만), 로그인 시도 카운터(`login_throttle`), 웹 푸시 구독, 보낸 알림. 동시에 들어오는 요청은 DB 제약으로 가립니다: 같은 문제에 응답을 기다리는 조치는 하나(`remote_actions_pending_issue`), 같은 탈것·지표에 해결되지 않은 실측 문제는 하나(`live_issues_open`), 실측 문제는 읽은 `checked_at`이 그대로일 때만 바꿈.
- 프레임은 0.5초마다 만들지만 조치·실측 문제·측정값은 1.5초 동안 인스턴스 메모리에 기억합니다. 다른 인스턴스에서 바뀐 것은 길어야 1.5초 뒤에 보입니다.

## 서버·DB 변경 승인과 마이그레이션

### 배포 전 승인

서버·DB(서버 폴더 `server/`, 서버 폴더 `workers/`)를 바꾸는 PR은 배포 전 대표(유신) 승인 대상입니다. `main`에 병합하면 바로 배포되므로 **승인 전에는 병합하지 않습니다.** PR 본문에 바꾸는 API·테이블·열, 언제 적용되는지, 되돌리는 방법을 적습니다. 다음 일도 하기 전에 승인을 받습니다.

- 운영 DB를 바꾸는 명령: 연결 문자열을 넣은 `pnpm db:migrate`, `pnpm device`
- `workers/notify-cron` 배포(병합으로 배포되지 않고 손으로 올림, [명령](#5분-알림-크론cloudflare-workers))
- 테이블·열 삭제, 형식 바꾸기처럼 데이터가 없어질 수 있는 스키마 변경

### 만들기와 적용

| 단계                 | 명령·동작                                                                                                                                                  | 자동/손            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 만들기               | 만드는 명령은 없음. `server/db/schema.sql`에 여러 번 돌려도 안전한 SQL을 직접 더함(`create table if not exists`, `alter table … add column if not exists`) | 손                 |
| 지금 운영(공개 데모) | `DATABASE_URL`이 없어 메모리 저장소로 동작. 적용할 DB가 없음                                                                                               | 해당 없음          |
| DB를 쓸 때           | `pnpm db:migrate`(`scripts/migrate.mjs`). `deploy.yml`은 돌리지 않으므로 새 열을 쓰는 코드를 병합하기 **전에** 적용                                        | 손                 |
| Vercel로 되돌렸을 때 | 빌드 명령 `vercel-build`가 `scripts/migrate.mjs`를 먼저 돌림                                                                                               | 자동(배포 빌드 중) |

적용 전 확인:

1. 바꾼 SQL에 `drop`·형식 변경이 있는지, 두 번 돌려도 같은 결과인지 봅니다. `migrate.mjs`는 문장을 `;`로 나눠 하나씩 실행하고 한 트랜잭션으로 묶지 않아, 중간에 실패하면 앞 문장은 적용된 채 남습니다.
2. 이 명령은 스키마만 바꾸지 않습니다. 데모 계정의 이름·권한·비밀번호를 코드 값으로 맞추고, 보관 기간이 지난 기록과 끝난 세션을 **지웁니다**.
3. 이전 코드도 새 스키마에서 도는지 봅니다(열은 먼저 더하고, 안 쓰게 된 열은 다음 판에서 지움).
4. Neon에서 되돌아갈 시점을 정해 둡니다(지금 요금제의 복원 가능 기간은 확인 안 됨). 이 저장소에는 DB 백업 스크립트가 없습니다.

### 마이그레이션 되돌리기

되돌리는 SQL은 따로 없습니다. **앞으로 고칩니다.**

1. 화면이 깨졌으면 먼저 [이전 버전으로 돌립니다](#되돌리는-방법). 새 열은 남지만 이전 코드는 쓰지 않습니다.
2. `server/db/schema.sql`에 바로잡는 문장을 더해 승인받고 `pnpm db:migrate`를 다시 돌립니다.
3. 데이터가 없어졌으면 대표 승인 뒤 Neon의 과거 시점 복원을 씁니다.

### 저장소가 하는 일

- 공개 데모 Worker에는 `DATABASE_URL`이 없어 메모리 저장소로 동작합니다. 로그인 세션은 서명한 데모 세션 쿠키(1시간)라 어느 인스턴스에서나 읽히지만, 원격 조치 기록은 인스턴스마다 따로 있습니다.
- DB를 쓸 때는 `pnpm db:migrate`(`DATABASE_URL_UNPOOLED` 필요, 운영 DB를 바꾸므로 먼저 확인)로 `scripts/migrate.mjs`가 `server/db/schema.sql`을 적용하고(여러 번 실행해도 안전), 데모 계정을 맞추고, 오래된 기록(측정값·로그인 시도 카운터 하루, 조치·해결한 실측 문제·알림 기록 7일, 끝난 세션)을 지웁니다. 측정값은 수신 API도 10분마다 하루 지난 것을 지웁니다. 풀러를 거치지 않는 `DATABASE_URL_UNPOOLED`를 씁니다.
- 배포가 뜸해도 쌓이지 않게 알림 크론도 하루 한 번(한국 시간 4시대) 같은 기준으로 지웁니다(`server/utils/retention.ts`, 응답의 `pruned`).

## 환경 변수

| 이름                                    | 환경          | 내용                                                                                                                                                           |
| --------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | 선택          | Neon 접속 정보(공개 데모 Worker에는 없음)                                                                                                                      |
| `SESSION_SECRET`                        | 운영·미리보기 | 세션 쿠키 서명 키(서명이 틀린 쿠키는 DB를 묻지 않고 거절). `DATABASE_URL`을 넣은 Worker나 Vercel 운영에 없으면 서버가 시작하지 않습니다(1.5.7)                 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | 운영·미리보기 | 웹 푸시 키 쌍(`web-push`의 `generateVAPIDKeys()`). 없으면 알림 버튼을 숨깁니다                                                                                 |
| `VAPID_SUBJECT`                         | 선택          | 푸시 서비스에 알리는 연락처(URL). 기본값은 운영 주소                                                                                                           |
| `CRON_SECRET`                           | 운영          | `/api/cron/notify` 인증. Cloudflare 워커 비밀·GitHub 저장소 비밀에도 같은 값(바꿀 때 세 곳을 함께)                                                             |
| `INGEST_TOKEN`                          | 선택          | 실차 수신 API의 공용 토큰(모든 탈것, 데모 장치·시험용). 실제 장치는 `pnpm device add`로 만든 장치 토큰(`devices` 테이블)을 씁니다([실차 연결](integration.md)) |

공개 데모 Worker에는 `CRON_SECRET`(2026-12-06, 크론 인증용) 말고는 아래 비밀값을 넣지 않았습니다(`SESSION_SECRET`이 없으면 기본 개발용 키로 서명하고 데모 계정만 열림). 넣으려면 `npx wrangler@4.161.0 secret put <이름> --config .output/server/wrangler.json`(표준 입력)으로 넣습니다. 다시 배포할 때 `wrangler.json`의 `vars`는 코드(`nuxt.config.ts`)가 정하는 값으로 덮이지만 비밀은 남습니다.

## 위험 알림(웹 푸시)

- 브라우저가 서비스 워커(`public/sw.js`)로 구독하고, 구독은 `push_subscriptions`에 저장합니다. 권한은 헤더의 **위험 알림** 버튼을 눌렀을 때만 요청합니다. 알림 아이콘은 PNG(`icon-192.png`, 배지는 흰 단색 `badge-96.png`)입니다(안드로이드 크롬은 SVG를 쓰지 못함). 알림을 누르면 열린 KAO 창을 그 화면으로 옮깁니다.
- iPhone(iOS 16.4+)은 홈 화면에 추가한 웹 앱만 웹 푸시를 받습니다. 웹 앱 매니페스트(`public/manifest.webmanifest`, 시작 화면 `/fleet`, `standalone`)가 있어 홈 화면에 추가하면 앱으로 열리고 알림 버튼이 보입니다. 아이콘은 `pnpm icons`로 파비콘에서 만듭니다.
- **5분마다** Cloudflare Workers 크론 트리거(`workers/notify-cron`)가 `/api/cron/notify`를 부릅니다. Vercel Hobby의 크론은 하루 한 번뿐이었고, GitHub Actions 예약 실행은 2026-11-14 확인 때 5시간 넘게 한 번도 돌지 않아(같은 계정 다른 저장소의 주간 예약도 8시간 반 늦음) 쓰지 않습니다. `.github/workflows/notify.yml`은 손으로 한 번 부를 때 쓰는 수동 실행용입니다.
- 관제 화면이 열려 있으면 스트림이, 실차 측정값이 들어오면 수신 API가 30초마다(인스턴스마다) 함께 검사합니다.
- 검사는 구독부터 확인해, 구독이 없으면 문제를 계산하지 않고(DB 질의 하나) `{ subscriptions: 0 }`으로 답합니다. 크론 워커는 그 답을 KV(`GATE`)에 1시간 기억해 그동안 서버·DB를 깨우지 않습니다. Neon 무료 요금제는 5분 쉬면 잠드는데, 5분마다 읽으면 거의 잠들지 못해 월 컴퓨트(100 CU-시간)를 넘길 수 있기 때문입니다. 새로 구독하면 길어야 1시간 뒤부터 크론이 다시 검사합니다(그동안은 관제 화면을 연 동안 스트림이 검사). 검사·정리에 실패하면 Vercel 로그에 남깁니다(인스턴스마다 1분에 한 번).
- 위험 등급이 된 열린 문제마다 구독마다 한 번만 보냅니다(`push_deliveries`). 보내지 못하면 기록을 지워 다음 검사 때 다시 보냅니다. 관제 요원은 전체, 회원은 자기 탈것의 문제만 받습니다.

## 5분 알림 크론(Cloudflare Workers)

`workers/notify-cron`은 크론으로만 실행되는 워커입니다(HTTP 주소를 열지 않음, `workers_dev = false`). 부르는 주소는 `wrangler.toml`의 `SITE_URL`, 인증은 워커 비밀 `CRON_SECRET`입니다.

아래 명령은 모두 저장소 루트에서 실행합니다(`--config`의 경로가 저장소 루트 기준). 워커는 요청에 `ofetch`를 쓰고 wrangler가 배포할 때 저장소의 `node_modules`에서 함께 묶으므로, 먼저 `pnpm install`을 해 둡니다.

```bash
npx wrangler@4.162.0 deploy --config workers/notify-cron/wrangler.toml                   # 크론 트리거(*/5 * * * *)와 함께 배포
npx wrangler@4.162.0 secret put CRON_SECRET --config workers/notify-cron/wrangler.toml   # 앱 Worker·GitHub와 같은 값(표준 입력)
npx wrangler@4.162.0 tail kao-notify-cron                                                # 실행 로그(상태 코드와 보낸 알림 수)
```

`CRON_SECRET`은 세 곳 모두 다시 읽을 수 없는 비밀이라, 바꿀 때는 새 값을 만들어 세 곳에 함께 넣고 앱 Worker를 다시 배포합니다. 로컬에는 커밋하지 않는 `.env.cron.local`에 사본을 둡니다. 세 곳의 값이 어긋나지 않도록 한 단계라도 실패하면 거기서 멈추게 이어 실행합니다(저장소 루트에서).

```bash
SECRET=$(openssl rand -hex 32) &&
  printf '%s' "$SECRET" | npx wrangler@4.161.0 secret put CRON_SECRET --config .output/server/wrangler.json &&
  printf '%s' "$SECRET" | gh secret set CRON_SECRET &&
  printf '%s' "$SECRET" | npx wrangler@4.162.0 secret put CRON_SECRET --config workers/notify-cron/wrangler.toml &&
  (umask 077 && printf 'CRON_SECRET=%s\n' "$SECRET" > .env.cron.local)
```

중간에 멈췄다면 고친 뒤 같은 블록을 처음부터 다시 실행합니다(새 값으로 세 곳을 다시 맞춤).

## 배포된 사이트 확인

```bash
curl -s https://kao-ryushin01.ryushin01.workers.dev/api/showroom          # 공개 요약
curl -s -c jar -H 'content-type: application/json' \
  -d '{"login":"operator","password":"kao-demo-2026"}' https://kao-ryushin01.ryushin01.workers.dev/api/auth/login
curl -sN -b jar https://kao-ryushin01.ryushin01.workers.dev/api/fleet/stream  # 0.5초마다 frame 이벤트
```
