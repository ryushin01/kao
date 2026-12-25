# 운영 매뉴얼

운영은 Cloudflare Worker `kao-ryushin01`(Nuxt SSR + `/api`, DB 없이 메모리 저장소로 도는 공개 데모)과 5분마다 알림을 검사하는 Cloudflare Workers 크론으로 구성됩니다. Neon(Postgres)은 `DATABASE_URL`을 넣을 때만 씁니다. 배포 구성은 `docs/DEPLOYMENT.md`에 있습니다.

## 확인할 곳

| 대상        | 위치                                                                                                                                         |
| :---------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| 운영 사이트 | `https://kao-ryushin01.ryushin01.workers.dev`                                                                                                |
| 배포        | Cloudflare Worker `kao-ryushin01`. `main` 병합 때 `.github/workflows/deploy.yml`(`gh run list -w deploy.yml`), 이 Mac에서는 `pnpm deploy:cf` |
| DB          | 없음(메모리 저장소). 쓰려면 Worker 비밀 `DATABASE_URL`(Neon)                                                                                 |
| 크론        | Cloudflare 워커 `workers/notify-cron`(KV `GATE`), 수동 실행 `.github/workflows/notify.yml`                                                   |
| 오류        | Worker 로그(`wrangler tail kao-ryushin01`, 대시보드 Observability, `[fleet/stream]`·`[cron/notify]` 접두사)                                  |

## 장애 등급

| 등급  | 정의                                                | 예시                                                 |
| :---- | :-------------------------------------------------- | :--------------------------------------------------- |
| SEV-1 | 사이트가 열리지 않거나 로그인·관제 화면이 모두 실패 | 배포 실패, `SESSION_SECRET` 누락으로 서버 시작 불가  |
| SEV-2 | 일부 기능 오류, 우회 가능                           | 실시간 스트림 끊김, 푸시 알림 미발송, 실차 수신 오류 |
| SEV-3 | 표시 문제                                           | 지도·3D 일부 표시 어긋남                             |

## 배포 직후 확인

Deploy 워크플로가 배포 뒤 아래 두 주소가 200인지 스스로 확인하고 아니면 실패합니다. 손으로 올렸을 때는 직접 확인합니다.

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://kao-ryushin01.ryushin01.workers.dev/
curl -s https://kao-ryushin01.ryushin01.workers.dev/api/showroom
```

로그인과 스트림 확인 명령은 `docs/DEPLOYMENT.md`의 "배포된 사이트 확인"에 있습니다. `npx wrangler@4.161.0 deployments list --name kao-ryushin01`로 병합 커밋 뒤 배포가 올라갔는지도 봅니다.

## 롤백

자세한 순서와 화면에서 하는 방법은 [되돌리는 방법](DEPLOYMENT.md#되돌리는-방법)에 있습니다.

1. `npx wrangler@4.161.0 rollback --name kao-ryushin01`으로 직전 정상 버전으로 되돌립니다.
2. 소스는 문제의 PR을 되돌리는 PR(`git revert -m 1 <병합 커밋>` 브랜치)로 고칩니다. `main`에 직접 푸시하지 않습니다.
3. DB 스키마는 `scripts/migrate.mjs`가 여러 번 실행해도 안전하게 적용합니다. 스키마를 바꾼 배포를 되돌릴 때는 새 열이 남아도 이전 코드가 동작하는지 먼저 확인합니다.
4. 운영 DB를 바꾸는 명령(`pnpm db:migrate`, `pnpm device`)은 사용자에게 먼저 묻습니다.

## 자주 겪는 문제

| 증상                                  | 원인과 조치                                                                                                                                                                                                                                                                                                                          |
| :------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 서버가 시작하지 않음                  | `SESSION_SECRET`이 필요한 환경인데 없습니다. `DATABASE_URL`을 넣은 Cloudflare Worker(`CLOUDFLARE=1`)와 Vercel 운영(`VERCEL_ENV=production`)은 키 없이 시작하지 않습니다(1.5.7부터). DB 없는 공개 데모 Worker는 기본 개발용 키로 데모 계정만 엽니다. 실제 데이터를 쓰면 `DATABASE_URL`보다 먼저 `wrangler secret put SESSION_SECRET`. |
| 머리글 아래에 "데모로 대신" 안내가 뜸 | Neon에 닿지 못해 데모 시뮬레이션·데모 로그인으로 대신하는 정상 동작입니다(`resilient.ts`). `DATABASE_URL`·Neon 상태를 확인합니다.                                                                                                                                                                                                    |
| Deploy 실행이 초록인데 배포가 안 됨   | 실행에 '배포하지 않음' 경고가 있으면 저장소 시크릿 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID`가 없는 것입니다. 실행이 `skipped`면 `main`이 아닌 브랜치에서 손으로 실행한 것입니다(`main`만 배포).                                                                                                                                |
| 로그인이 429                          | 15분 창에서 같은 아이디·주소 10번, 같은 주소 50번을 넘었습니다. 15분 뒤 다시 시도합니다.                                                                                                                                                                                                                                             |
| 스트림이 50초마다 끊김                | 정상입니다. 함수 최대 실행 시간(60초)보다 먼저 닫고 EventSource가 1초 뒤 다시 연결합니다.                                                                                                                                                                                                                                            |
| 푸시 알림이 안 옴                     | `VAPID_*` 키, 크론의 `CRON_SECRET`(앱 Worker·GitHub·크론 워커가 같아야 함), 구독 여부를 확인합니다. 구독이 없으면 크론 워커가 1시간 동안 서버·DB를 깨우지 않습니다. 공개 데모 Worker에는 `VAPID_*`가 없어 알림이 가지 않습니다(`CRON_SECRET`은 있어 크론 호출은 200). iPhone은 홈 화면에 추가한 웹 앱만 푸시를 받습니다.             |
| 다른 인스턴스의 조치가 늦게 보임      | 조치·실측값을 인스턴스 메모리에 1.5초 기억하므로 길어야 1.5초 뒤에 보입니다.                                                                                                                                                                                                                                                         |
| 1102·1101 오류(Workers 한도)          | 무료 요금제는 요청당 CPU 10ms입니다. 어느 화면에서 나는지 `wrangler tail`의 `cpuTime`으로 보고, 서버 렌더링이 무거우면 그 화면을 미리 그리거나 클라이언트로 옮깁니다(`/`는 이미 미리 그림).                                                                                                                                          |
| 로컬 E2E 포트 충돌                    | `CI=1`로 돌리면 CI와 같은 조건(브라우저 2개)입니다.                                                                                                                                                                                                                                                                                  |
| 커밋이 `lint-staged`에서 멈춤         | 스테이징한 파일의 ESLint·Stylelint·Prettier 오류를 고칩니다. `--no-verify`로 우회하지 않습니다.                                                                                                                                                                                                                                      |

## 비밀값 바꾸기

`CRON_SECRET`은 앱 Worker·GitHub 저장소 비밀·크론 워커 비밀 세 곳을 함께 바꿉니다(`docs/DEPLOYMENT.md`의 이어 실행 명령). 그 밖의 값은 `wrangler secret put <이름> --config .output/server/wrangler.json`으로 넣습니다.

## 사후 분석

SEV-1·2는 복구 뒤 원인과 재발 방지(테스트·검사 추가)를 PR 본문과 `CHANGELOG.md`에 남깁니다.
