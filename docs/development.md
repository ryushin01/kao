# 개발 가이드

## 구조

Nuxt 4의 `app/` 폴더는 라우트와 진입점만 둡니다. 화면 코드는 모두 `src/`에 [Feature-Sliced Design v2.1](https://feature-sliced.design) 계층으로 나눕니다.

| 위치 | 역할 |
|---|---|
| `app/app.vue`, `app/error.vue` | `@app`, `@pages/not-found`를 그리기만 합니다 |
| `app/pages/**.ts` | `src/pages`의 페이지 컴포넌트를 다시 내보내기만 합니다 |
| `src/app` | 진입 컴포넌트(`entrypoint`)와 전역 스타일(`styles`) |
| `src/pages` | 소개(`home`), 관제 센터(`fleet`), 탈것 상세(`vehicle`), 오류(`not-found`) |
| `src/widgets` | 헤더, 푸터, 블랙홀 배경, 관제 지도, 미니어처 전시, 조치 기록, 화면 낭독기 알림 |
| `src/features/remote-action` | 원격 조치 확인과 전송 |
| `src/entities/vehicle` | 모델 제원, 미니어처 3D 모델, 실시간 스트림, 지표·카드 UI |
| `src/shared` | API 계약과 요청(`api`), 경로 좌표(`config`), 포맷·모션·Three.js 무대(`lib`), 기본 UI(`ui`) |
| `server/` | Nitro API와 주행 시뮬레이션 |

- 슬라이스는 공개 API(`index.ts`)로만 가져옵니다. 별칭은 `@app`, `@pages`, `@widgets`, `@features`, `@entities`, `@shared`입니다.
- three.js를 쓰는 코드는 공개 API를 따로 둡니다: 미니어처는 `@entities/vehicle/index.three`(슬라이스의 두 번째 공개 API, Next.js의 `index.server.ts`와 같은 방식), 무대·조명 환경은 `@shared/lib/three`. 지연 로딩하는 3D 장면(`tracker-scene.ts`, `showcase-scene.ts`)만 가져옵니다. 한 공개 API에 섞으면 `MODEL_PROFILES`·`formatNumber`만 쓰는 화면 조각에도 three.js가 붙습니다(0.16.0까지 소개 화면이 three.js 일부 295KB를 받았음).
- Nuxt의 자동 가져오기는 끄고(`imports.autoImport: false`) `vue`, `#imports`, `#components`에서 직접 가져옵니다. 그래서 컴포넌트를 Storybook과 Vitest에서 Nuxt 없이 그릴 수 있습니다.
- `pnpm lint:fsd`(Steiger)로 계층 규칙을 검사합니다.

## 서버와 시뮬레이션

| 경로 | 권한 | 내용 |
|---|---|---|
| `GET /api/showroom` | 공개 | 소개 화면용 모델·도장·열린 문제 수(위치·회원 정보 제외) |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session` | 공개 | 로그인(서버 세션, 쿠키 `kao_session`, 7일. 실패가 쌓이면 429), 로그아웃(그 세션만 끊음), 현재 사용자와 웹 푸시 공개 키 |
| `GET /api/fleet` | 로그인 | 볼 수 있는 탈것의 현재 프레임 |
| `GET /api/fleet/stream` | 로그인 | 0.5초마다 프레임을 보내는 SSE. 50초마다 닫고 1초 뒤 다시 연결(`retry`). 브라우저가 받으면 gzip(이벤트마다 플러시) |
| `POST /api/vehicles/:id/actions` | 관제 요원 | `{ issueId, action }`. 맞지 않는 조치 422, 이미 조치 중 409 |
| `GET /api/vehicles/:id/history?metric=&minutes=` | 로그인(볼 수 있는 탈것) | 10·30·60분 지표 이력 120점 |
| `POST/DELETE /api/push/subscriptions`, `POST /api/push/test` | 로그인 | 웹 푸시 구독·해지, 시험 알림 |
| `GET /api/cron/notify` | `CRON_SECRET` | 위험 등급 문제 웹 푸시 |
| `POST /api/ingest/telemetry` | 장치 토큰·`INGEST_TOKEN` | 실차 측정값·GPS 수신. 응답에 차량이 받아 갈 명령([실차 연결](integration.md)) |
| `GET /api/ingest/commands?vehicleId=` | 장치 토큰·`INGEST_TOKEN` | 차량이 아직 응답하지 않은 원격 조치 명령 |
| `POST /api/ingest/commands/:id/ack` | 장치 토큰·`INGEST_TOKEN` | 명령 적용 결과 `{ vehicleId, result: applied \| failed, message? }` |

쿠키를 쓰는 변경 요청은 `Origin`이 같은 사이트일 때만 받습니다(SameSite=Lax에 더한 CSRF 방어. 주소로 읽을 수 없는 `Origin: null`도 403).

모든 응답에 보안 헤더를 붙입니다(`nuxt.config.ts`의 `routeRules`): `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'`와 `X-Frame-Options: DENY`(원격 조치 화면을 다른 사이트가 겹쳐 띄우는 클릭재킹 방지), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`(카메라·마이크·위치 등 끔), `Cross-Origin-Opener-Policy`. Nuxt가 설정 스크립트를 인라인으로 넣어 `script-src`까지 막는 CSP는 쓰지 않습니다. Nuxt가 붙이는 `X-Powered-By`는 `server/plugins/hide-powered-by.ts`가 뺍니다.

### 실시간 스트림

서버는 `server/api/fleet/stream.get.ts`, 화면은 `src/entities/vehicle/model/live-fleet.ts`입니다.

- 서버는 0.5초마다 프레임을 보내고, 서버리스 함수 제한(60초)보다 먼저 50초마다 닫습니다. 첫 줄 `retry: 1000`으로 브라우저가 1초 뒤 다시 연결합니다.
- 브라우저가 gzip을 받으면 스트림을 gzip으로 보내고 이벤트마다 동기 플러시합니다(`server/utils/event-stream.ts`). 프레임이 서로 비슷해 앞 프레임을 참조해 압축되므로, 프레임 하나가 약 10 KB에서 300바이트 안팎이 됩니다(Vercel 미리보기 실측: 초당 20 KB → 0.6 KB, 0.5초마다 바로 도착). h3의 스트림은 `no-transform`이라 Vercel이 압축하지 않습니다.
- EventSource는 네트워크가 끊기면 스스로 다시 붙지만, 서버가 200이 아닌 응답(세션이 끝난 401, 배포·장애의 5xx)을 주면 영영 닫습니다. 화면은 그때 현재 프레임(`/api/fleet`)을 받아 바로 보여 주고, 401이면 로그인 화면으로(로그인하면 돌아옴), 아니면 1·2·4·8·16·30초 간격으로 다시 엽니다.
- 탭이 1분 넘게 숨겨지면 스트림을 닫고(전송량·함수 시간·DB 질의를 아낌), 다시 보이면 곧바로 프레임을 받아 이어 갑니다. 지표 이력도 숨긴 동안은 다시 받지 않습니다. 위험 알림은 웹 푸시가 맡습니다.

### 시뮬레이션(`server/utils/sim/engine.ts`)

시간의 순수 함수입니다. 같은 시각과 같은 조치 기록이면 어느 서버에서든 같은 결과를 냅니다.

- **속도·위치**(`server/utils/sim/drive.ts`): 경로 위치마다 낼 수 있는 속도 표를 만듭니다. 구간별 제한속도(`routes.ts`의 `speedLimits`)와 탈것 최고 속도(`cruise`) 가운데 낮은 값에서, 굽이는 √(횡가속 × 반지름)까지 줄이고, 신호(`signals`)에서는 섭니다(신호마다 0~40초, 열에 셋은 녹색). 그 위에 가속·감속 한계(`handling`)를 지킵니다. 차는 이 표 × 교통 흐름 배수(`pace`, 사인파 둘의 합)로 달립니다. 배수의 적분(유효 시간)이 표로 만든 한 바퀴 시간표와 같으므로, 어느 시각이든 위치를 시간표에서 바로 찾습니다(서버리스에서도 시간의 순수 함수). 한 시간 평균은 G80 도심 20km/h(38% 정차), 아벤타도르 51km/h(최고 80), 파니갈레 남산 27km/h(32% 정차), 스트라이다 16.5km/h입니다. 속도 제한 조치는 평소 최고 속도의 60%(도심이면 30km/h), 출력 제한은 80%로 묶고, 걸린 90초는 제한 때문에 덜 간 만큼을 500ms 칸으로 수치 적분해 뺍니다(겹치면 더 낮은 제한). 지난 제한 구간의 적분은 조치 목록마다 한 번만 계산해 두고 지금 걸린 구간만 이어서 적분합니다(`cap-deficit.ts`. 처음부터 다시 적분한 값과 비트 단위로 같고, 탈것마다 제한 조치가 30건 쌓인 날도 프레임 0.2ms·60분 이력 2ms. 0.14.0까지는 437ms·9.5초). 바퀴 수(`lap`, 매시 정각부터)와 진행률(`progress`)은 실제로 달린 위치입니다. 관제 지도 위치(`mapProgress`)는 유효 시간을 12배(`TIME_SCALE`) 한 위치라, 실제로 한 바퀴를 돌면 지도에서는 정확히 12바퀴를 돌고 지도에서도 굽이·신호에서 느려집니다. 지도 위치의 속도(`mapSpeed`)를 따로 주어 지도는 그 12배로 내다봅니다. 화면의 카드·주행 위치 표·상세는 실제 속도 기준 값을 쓰고, 지도 제목에는 "지도 12배속"이라고 밝힙니다.
- **문제**: KST 0시부터 45초 칸마다 시드 난수로 후보를 뽑고, 같은 지표에 진행 중인 문제가 있거나 동시에 2건이면 건너뜁니다. 문제는 지표를 나쁜 쪽으로 천천히 밀고(경고 단계 2분 이상), 조치하면 멈춘 뒤 지수로 회복합니다. 조치가 없으면 15분 뒤 저절로 끝납니다. 문제 id는 `탈것-지표-날짜-칸`이라 조치 기록과 이어집니다.
- **이력**: 시뮬레이션은 지난 시각을 다시 계산하므로 따로 저장하지 않습니다. 실차 측정값이 있던 시각은 저장한 측정값을 씁니다.

### 실차 연동(`server/utils/sim/live.ts`, `server/utils/ingest.ts`)

30초 안에 측정값이 들어온 탈것은 시뮬레이션 대신 실측값·GPS·실측 문제를 씁니다. 시뮬레이션처럼 상태는 저장한 기록(측정값, 실측 문제, 명령과 차량 응답)만으로 계산하는 순수 함수(`live.ts`)이고, 수신 API(`ingest.ts`)가 측정값이 올 때마다 실측 문제를 열고·올리고·해결해 저장합니다. 늦게 도착한 측정값은 이력에만 저장하고, 겹친 요청은 문제의 `checked_at`(마지막으로 반영한 측정 시각)이 그대로일 때만 저장해 서로 덮어쓰지 않습니다. 0시 직전에 보낸 명령도 응답·회복을 기다리거나 그 명령으로 해결한 문제가 화면에 남아 있는 동안은 계속 보도록, 조치는 0시 32분 전부터 읽습니다. 원격 조치는 실측 문제면 명령으로 쌓였다가 차량이 받아 가 응답(applied·failed)하고, 2분 안에 응답이 없거나 실패하면 다시 조치할 수 있게 엽니다. 수신 API는 탈것 하나에 묶인 장치 토큰(`devices.ts`, DB에는 SHA-256만)이나 개발·시험용 공용 토큰(`INGEST_TOKEN`)으로 인증하고, 웹훅을 등록한 장치에는 명령을 서명해 바로 보냅니다(`webhook.ts`: https만, 내부망 주소 차단, 리다이렉트 없음, 5초). 규칙과 API 형식은 [실차 연결](integration.md)에 있습니다. 시뮬레이션의 위치·문제 일정은 실차 명령의 영향을 받지 않습니다.

### 저장소(`server/utils/store/`)

`DATABASE_URL`이 있으면 Neon(`postgres.ts`), 없으면 메모리(`memory.ts`)를 씁니다. 로컬 개발·테스트·미리보기 배포는 메모리 저장소이며 데모 계정이 들어 있습니다. 테이블은 계정(`users`), 원격 조치와 실차 명령 응답(`remote_actions`), 실측 문제(`live_issues`), 측정값·GPS(`telemetry_readings`, 하루 보관), 실차 장치(`devices`), 웹 푸시 구독·발송 기록입니다. 스키마는 `server/db/schema.sql`, 적용은 `pnpm db:migrate`([배포](deploy.md)).

### 로그인과 화면 접근

<img src="images/login.jpg" alt="아이디·비밀번호 입력란과 관제 요원·회원 01~07 데모 계정 버튼이 있는 로그인 화면" width="320">

- 계정: 관제 요원(`operator`)과 회원(`member01`~`07`, 각자 탈것 하나). 비밀번호는 scrypt로 해시하고, 요청을 처리할 때는 비동기 scrypt로 확인합니다(동기로 하면 같은 인스턴스의 관제 스트림까지 멈춤). 없는 아이디도 같은 비용의 가짜 해시를 확인해 응답 시간으로 계정이 있는지 알 수 없습니다. 데모 계정 목록은 `src/shared/api/contract.ts`의 `DEMO_ACCOUNTS`.
- 세션(`server/utils/session.ts`): 로그인마다 무작위 토큰을 만들어 쿠키에는 `<토큰>.<서명>`을, DB(`sessions`)에는 토큰의 SHA-256만 둡니다. 요청마다 세션과 계정을 한 번에 조회하고, 로그아웃은 그 세션만 지웁니다(데모 계정을 여러 사람이 함께 쓰므로 계정의 다른 세션은 그대로).
- 시도 제한(`server/utils/login-guard.ts`): 15분 창 안에서 같은 아이디·같은 주소로 10번, 같은 주소로 50번을 넘게 시도하면 429(`Retry-After: 900`). 비밀번호를 확인하기 전에 키마다 카운터(DB `login_throttle`)를 행 잠금으로 하나 올려 세므로, 틀린 요청이 한꺼번에 몰려도 확인은 제한 수만큼만 합니다. 성공하면 그 아이디·주소 카운터를 비우고 주소 카운터는 하나 되돌려, 성공한 로그인은 주소 제한에 쌓이지 않습니다. 막아서 비밀번호를 확인하지 않은 시도도 제한을 넘지 않은 쪽 카운터에서 되돌려, 막힌 아이디를 계속 두드려도 같은 주소의 다른 사람은 막히지 않습니다. 되돌릴 때는 예약한 창일 때만 내립니다(확인하는 사이 창이 바뀌면 그대로). 아이디만으로 막으면 남이 일부러 틀려 데모 계정을 잠글 수 있어 아이디는 주소와 묶어 셉니다. 주소는 Vercel이 덮어쓰는 `x-forwarded-for`(직접 띄운 서버는 연결 주소)입니다.
- 로그인 뒤에는 `redirect`로 받은 같은 사이트 경로로 돌아갑니다. `//`, `/\`, 탭·줄바꿈이 든 주소는 버립니다(`src/pages/login/lib/safe-redirect.ts`).
- 화면 접근은 전역 라우트 미들웨어(`src/app/routes/auth-guard.ts`)가 정합니다: `/fleet`은 관제 요원만(회원은 자기 탈것으로), `/fleet/:id`는 관제 요원이나 그 탈것의 회원만.
- API도 같은 규칙을 서버에서 다시 확인합니다(`server/utils/session.ts`).

## 탈것 분류

분류와 대표 모델은 `src/entities/vehicle/config/categories.ts`의 `VEHICLE_CATEGORIES`에 있습니다(세단 `sedan`, 슈퍼카 `supercar`, 슈퍼바이크 `superbike`, 자전거 `bicycle`, 전기자동차 `ev`, SUV `suv`, MPV `mpv`). 탈것의 분류는 서버 `fleet-specs.ts`의 `kind`로 정하고, 화면은 분류 이름을 `CATEGORY_LABELS`에서 가져옵니다. 소개 화면은 분류를 고르면 그 분류의 등록 탈것을 그 도장으로 턴테이블에 올리고, 관제 센터는 분류 필터로 아래 목록을 거릅니다. 턴테이블 카메라(`frameShowcase`)는 미니어처의 경계 구에 맞춰 거리를 잡고, 키가 큰 SUV·MPV처럼 턴테이블 앞쪽 가장자리가 화면 아래로 벗어나면 들어올 때까지 물러납니다.

분류마다 대표 모델의 등록 탈것이 한 대씩 있고, 모두 관제 지도의 실제 도로를 달립니다(7대). 분류를 더할 때는 아래를 함께 더합니다. `server/utils/fleet-specs.test.ts`가 분류마다 탈것·경로·회원 계정·지도용 모델이 있는지 확인합니다.

1. 분류·모델: `VehicleKind`·`VehicleModelId`(`src/shared/api/contract.ts`), `VEHICLE_CATEGORIES`, `MODEL_PROFILES`, 직접 만든 모형(`lib/miniatures`), 관제 지도의 미니어처 크기(`MINIATURE_LENGTH`)
2. 실제 3D 모델: `scripts/build-models.mjs`의 `MODELS`에 넣고 `pnpm build:models <id>`(원본 GLB와 지도용 `.lite.glb`), `MODEL_ASSETS`에 `url`·`liteUrl`
3. 경로: `scripts/build-seoul-map.mjs`의 `ROUTE_PLANS`에 넣고 `pnpm build:map`(탈것마다 다른 경로)
4. 탈것: `server/utils/fleet-specs.ts`의 `VEHICLE_SPECS`(경로, 도장, 순항 속도, 가감속, 지표와 문제)
5. 회원: `DEMO_MEMBERS`(`contract.ts`). 운영 DB에는 배포할 때 `scripts/migrate.mjs`가 넣습니다

## 서울 지도

관제 지도는 OpenStreetMap 서울 데이터(© OpenStreetMap 기여자, ODbL 1.0)로 그립니다. `pnpm build:map`(`scripts/build-seoul-map.mjs`)이 Overpass API에서 받은 원본(`assets-src/osm/`, 커밋하지 않음)으로 두 파일을 만듭니다. 없는 원본만 받고, `--fetch`면 모두 다시 받습니다. 공용 서버는 큰 요청을 502·504로 끊으므로 넓은 범위는 조각(2×2, 3×3)으로 나눠 받고 서버 세 곳을 돌아가며 다시 요청합니다. 오류 없이 빈 결과를 준 조각은 다른 서버에 한 번 더 묻고, 원본마다 조각별로 받은 수를 로그에 남깁니다(한 조각만 비면 보이게). 중층 건물은 도심 전체를 받으면 너무 많아, 이번 실행에서 만든 경로의 450m 안만 경로마다 묻습니다(Overpass `around`). 받아 둔 원본에 어떤 경로·조건으로 받았는지(`key`) 적어 두어, 경로를 바꾸거나 더하면(또는 원본을 읽지 못하면) `--fetch` 없이도 다시 받습니다.

| 결과 | 내용 |
|---|---|
| `src/shared/config/routes.ts` | 탈것마다의 주행 경로(위도·경도 닫힌 경로, 실제 길이, 구간별 제한속도, 신호 위치). 직접 고치지 않고 스크립트의 `ROUTE_PLANS`를 고친 뒤 다시 만듭니다 |
| `public/maps/seoul.json` | 도로·한강·공원·지상 철도·높은 건물과 경로 주변 중층 건물(지도 중심 기준 m 정수 좌표를 앞 점과의 차이로 줄인 차분 부호화, 약 760KB. 전송은 압축해 약 296KB) |

지도는 두 겹입니다. 경로가 있는 안쪽 도심(약 10.8×9.3km)은 골목길·자전거길, 지상 철도·철교(터널·지하와 차량기지·측선 제외, 210줄)와 높은 건물(10층 이상이거나 30m 이상, 5,071동), 경로 450m 안의 중층 건물(6~9층이거나 20~30m, 206동)까지, 바깥 고리(약 25×21km)는 큰길(고속도로·도시고속도로·간선·보조간선)과 물·공원만 그립니다. 전체 보기에서 지도가 화면 끝에서 끊기지 않고, 끝 3km는 바닥색으로 서서히 흐려집니다(`edgeFade`).

- **경로**: 경유점(도로 이름, 진행 방향, 필요하면 `bridge:name` 같은 태그)을 400m 안의 맞는 교차점에 붙이고 최단 경로로 잇습니다. 일방통행(`oneway` 태그와, OSM에서 따로 적지 않아도 한 방향인 고속도로·회전교차로)을 지키므로 실제로 달릴 수 있는 길만 지나고, 교차로 구조 때문에 크게 돌아가는 다리·방향 조합은 피해 골랐습니다. G80 광화문 도심 순환(세종대로·을지로·남대문로·종로, 2.2km), 아벤타도르 동작·한남 한강 순환(강변북로·한남대교·올림픽대로·동작대교, 8.8km), 파니갈레 남산 순환(퇴계로·장충단로·소월로, 9.8km), 스트라이다 여의도 한강 자전거길(한강남자전거길·여의샛강자전거길, 8.2km), 에센시아 마포·원효대교 순환(마포대교·강변북로·원효대교·여의도, 5.9km), 아르카나 용산공원 순환(이태원로·녹사평대로·서빙고로·한강대로, 6.6km), 알파드 서울역·삼각지 순환(한강대로·백범로·청파로, 6.1km)입니다.
- **제한속도·신호**: 경로가 지나는 도로의 `maxspeed`를 구간별로 적고, 없으면 이름이 같은 도로에 가장 많이 붙은 값, 그것도 없으면 도로 등급 기본값(도시고속도로 80, 일반 도로 50, 진출입로 40, 자전거길 20)을 씁니다. 신호는 경로가 지나는 신호등·신호 있는 횡단보도 노드(원본 `signals`)이고, 60m 안에 붙은 것은 하나로 칩니다(도심 5곳, 남산 20곳, 용산공원 10곳, 서울역·삼각지 7곳, 마포·원효대교 1곳, 한강 순환·자전거길은 없음).
- **좌표**: `src/shared/lib/route-geo.ts`가 위도·경도와 지도 좌표(m)를 오가고 경로 위 위치(진행률)를 계산합니다. 서버(GPS를 경로 위치로), 관제 지도, 데모 장치, 생성 스크립트가 같은 함수를 씁니다(Node가 TS를 그대로 불러오도록 타입만 가져옴).
- **도형 만들기**(`src/widgets/fleet-tracker/lib/map-geometry.ts`, 웹 워커 `seoul-map.worker.ts`): 지도 데이터를 받아 풀고 삼각형으로 나누는 일은 워커가 하고, 결과(typed array)를 복사 없이 넘깁니다. 메인 스레드는 그 배열로 메시만 만들고, 워커를 못 쓰면 같은 함수를 메인 스레드에서 부릅니다. 한 번 만든 도형은 화면을 다시 열 때 그대로 씁니다.
- **그리기**(`src/widgets/fleet-tracker/lib/seoul-map.ts`): 도로는 등급별 폭(멀리서도 보이게 실제보다 넓게)의 띠, 한강·공원은 평면 도형입니다. 지상 철도는 길보다 가늘고 차가운 회색(`RAIL_STYLE`)의 띠로, 골목·자전거길·진출입로 위와 보조간선 이상의 큰길 아래에 그립니다. 모두 지면 높이라 깊이 대신 그리는 순서로 겹치고, 띠는 꺾이는 점을 마이터로 이어 매끄럽습니다. 건물은 바닥 둘레를 실제 높이만큼 세운 각기둥이고, 조명 계산 없이 면 방향으로 미리 칠합니다(남서쪽 해를 받는 벽은 밝게, 북동쪽 붉은 역광을 받는 벽은 붉게, 아래로 갈수록 어둡게).
- **장면**(`tracker-scene.ts`): 장면 1은 실제 200m이고, 미니어처는 카메라 거리에 맞춰 화면 크기를 일정하게(가까이 따라가면 조금 크게) 둡니다. 미니어처·상태 고리·주행 꼬리는 깊이를 지운 뒤 겹쳐 그리는 장면(`stage.overlay`)에 두어 건물에 가려지지 않습니다. 경로에는 220m마다 진행 방향 V자를 그리고, 탈것을 따라가면 그 경로를 밝히고 나머지는 흐리게 합니다. 주행 꼬리는 지나온 길을 따라 미니어처 길이 × 속도(km/h)/20(최대 3배)만큼 남고 멈추면 사라집니다. 전체 보기는 화면 비율에 맞춰 일곱 경로가 다 들어오는 거리로 맞추고, 지명 몇 곳(`config/places.ts`)을 이름표로 띄웁니다. 장면은 매 프레임 이름표 자리를 한꺼번에 넘기고, `label-layout.ts`가 겹치지 않게 놓습니다(탈것 이름표는 위나 옆 가운데 덜 움직이는 쪽으로 비켜 서고 선으로 잇고, 지명은 이름표·미니어처와 겹치면 숨김).

## 미니어처

### 실제 3D 모델 (G80, Aventador, Panigale, Essentia, Arkana, Alphard)

1. Sketchfab에서 glTF로 받아 `assets-src/<모델 id>/`에 풉니다. 이 폴더는 git에 올리지 않습니다.
2. `pnpm build:models [모델 id]`로 `public/models/<모델 id>.glb`를 만듭니다. 설정은 `scripts/build-models.mjs`의 `MODELS`에 있습니다.
   - 모든 노드 변환을 메시에 굽고 실제 전장·+x 앞·바닥 y=0으로 맞춥니다(`forward`로 원본의 앞 방향 지정).
   - 이름이 제각각이라 바퀴는 위치로 고릅니다. `wheels`에 축 중심·반지름·폭을 적으면 그 원기둥 안의 삼각형을 `wheel_N` 노드(원점 = 축 중심)로 옮깁니다. 캘리퍼(`/calip/i`)는 몸체에 남깁니다.
   - `paint` 정규식에 맞는 재질에 `extras.kaoPaint`를 붙여 화면에서 회원 도장 색으로 바꿉니다.
   - `--inspect`를 붙이면 맞춘 뒤 재질별 위치·삼각형 수를 출력합니다. 바퀴 좌표와 도장 재질은 이 값으로 정합니다.
   - 관제 지도용 가벼운 버전(`.lite.glb`)도 함께 만듭니다. 큰 부품만 크게 줄이고, 작은 부품(삼각형 1,500개 미만)은 가장자리를 잠근 채 조금만 줄이며, 반투명 유리는 줄이지 않습니다(얇은 열린 면이라 줄이면 구멍이 남). `--lite-only`는 이미 만든 GLB에서 가벼운 버전만 다시 만듭니다. 재질·텍스처가 아주 많은 모델(Alphard: 재질 95개, 텍스처 91장)은 `liteFlatten`으로 텍스처를 평균 색으로 바꾸고 UV를 지운 뒤 줄입니다(UV 이음매가 단순화를 막고, 지도 크기에서는 텍스처가 보이지 않음. 108K → 38K 삼각형, 2.5MB → 310KB). 텍스처 알파로 비치는 곳을 정하는 재질(BLEND·MASK)은 텍스처를 그대로 둡니다.
   - 원본에 빠진 바퀴는 `mirror`(빠진 바퀴: 복사할 바퀴)로 반대쪽 바퀴를 거울 복사합니다. Arkana 원본에는 앞 왼쪽 바퀴(타이어·휠·브레이크)가 없습니다. 바퀴 재질의 앞뒤·좌우 범위는 `--wheel-bounds <재질 정규식>`, 한 상자 안의 재질은 `--at x0,x1,y0,y1,z0,z1`(각 축의 작은 값부터, 음수 가능)로 봅니다. 예: `node scripts/build-models.mjs renault-arkana --wheel-bounds tire`(모델 id를 빼면 모든 모델).
   - 부품·삼각형이 아주 많은 원본(Alphard: 삼각형 300만 개, 노드 수천 개)은 `joinFirst`로 같은 재질끼리 먼저 합친 뒤 줄이고, `dropNormals`로 법선을 지워 갈라진 정점이 단순화를 막지 않게 합니다(화면이 불러올 때 다시 계산). `textureSize`로 텍스처를 더 줄입니다. 몸체 부품은 이름을 지워 합쳐지게 합니다(바퀴 `wheel_N`만 이름을 남김).
   - Essentia는 콘셉트카라 공식 전장이 없어, 타이어 지름이 실제 GT 타이어(약 0.77m)가 되도록 맞춘 어림값(4.6m)을 씁니다. 원본 유리는 흰 반투명(거칠기 0.6)이라 젖빛 유리처럼 보여, `glass`(재질 정규식, RGBA 선형 색, 거칠기)로 실내가 비치는 짙은 유리로 바꿉니다.
3. 화면은 `MODEL_ASSETS`(`src/entities/vehicle/config/model-assets.ts`)에 등록된 모델만 불러오고, 출처는 README의 '출처' 표에 적고, 푸터에는 그 표로 가는 링크만 둡니다(CC BY 4.0, Alphard는 Sketchfab Standard).

화면은 직접 만든 모형을 먼저 그리고, `loadModelMiniature`로 GLB를 받으면 바꿔 끼웁니다. 받지 못하면 직접 만든 모형을 계속 씁니다.

### 직접 만든 모형

`src/entities/vehicle/lib/miniatures/`에 모델마다 파일이 하나씩 있습니다. 옆모습 윤곽을 밀어 낸 몸체(`extrudeProfile`), 바퀴 자리를 파낸 바닥선(`sillWithArches`), 원통·상자 부품으로 만들며 좌표는 실제 치수(m)입니다. 관제 지도에서는 카메라 거리에 맞춰 화면 크기를 일정하게 키우고, 이륜차는 `leanPivot`으로 굽은 쪽으로 기울입니다. 각도는 지도 위 경로가 굽은 정도(`turnRateAt`, 앞뒤 25m의 진행 방향 차이)와 실제 속도로 정합니다(`leanAngle` = atan(v²κ/g), 슈퍼바이크 35°·자전거 20°까지). 파니갈레의 기울기 지표도 같은 식으로 실제 위치에서 계산합니다.

## 성능

3D는 무거우므로 화면에 보일 때가 되어서야 준비합니다.

- **소개 화면의 블랙홀 배경**은 셰이더 하나만 그리므로 three.js 없이 WebGL을 직접 씁니다(`widgets/event-horizon/lib/shader-canvas.ts`). 소개·로그인 화면 첫 로딩에서 three.js를 받지 않습니다(JS 264KB, gzip 약 104KB. 0.16.0까지 535KB·179KB).
- **턴테이블과 관제 지도**는 화면 가까이(300px) 왔을 때(`whenNearViewport`) three.js와 3D 모델(관제 지도는 서울 지도 데이터도)을 받아 장면을 만듭니다. 그리기 반복은 블랙홀 배경과 함께 `@shared/lib`의 `createFrameLoop`을 씁니다: 재생 중이고 화면 안에 있고 탭이 보일 때만 매 프레임 그리고(다른 탭에서 돌아와도 화면 밖 장면은 그리지 않음), 화면 밖이거나 탭이 숨겨진 동안의 다시 그리기 요청(자동 회전·따라가기 때 카메라 컨트롤의 `change`)은 기억했다가 다시 보일 때 한 번 그립니다. 반복 중에는 같은 프레임을 두 번 그리지 않습니다. 지도 데이터를 받지 못하면 다음에 지도를 열 때 다시 받습니다.
- **모델 바꾸기**: 캐시한 3D 모델 원본과 복제본은 형상·재질을 함께 씁니다(`markShared`). 턴테이블에서 분류를 바꿀 때는 그 장면이 만든 자원(도장 재질·직접 만든 모형)만 지우고, 공유 자원은 모델 트리 대신 그 형상·재질만 들고 있다가(`sharedResourcesOf`, 모델 수만큼) 장면을 닫을 때 지웁니다(다시 고를 때 다시 올리거나 셰이더를 다시 만들지 않고, 닫을 때는 렌더러가 건 리스너를 풀어 메모리에서 빠지게).
- **정적 자산 캐시**: 파일 이름에 해시가 없는 `/models`·`/maps`·`/fonts`·아이콘은 하루 캐시 + 일주일 `stale-while-revalidate`(`nuxt.config.ts`의 `routeRules`). 모델·지도를 다시 만들면 하루 안에 바뀌고, 바로 바꿔야 하면 파일 이름을 바꿉니다. `_nuxt` 조각은 해시가 있어 1년 immutable.
- 장면을 만들 때 3D 모델 다운로드(`preloadModel`)를 조명 환경(PMREM) 계산보다 먼저 걸고, meshopt 압축은 웹 워커 2개에서 풉니다. 반사 지도는 턴테이블·관제 지도 모두 한 면 256입니다(three.js 0.187의 `PMREMGenerator`는 256보다 작게 만들지 않습니다).
- **셰이더 미리 컴파일**(`shared/lib/three/stage.ts`의 `precompile`): three.js는 처음 그릴 때 셰이더를 컴파일하고 끝날 때까지 기다려 메인 스레드가 수백 ms~수 초 멈춥니다. 장면은 `compileAsync`(브라우저의 `KHR_parallel_shader_compile`로 기다리지 않고 완료 확인)로 물체마다 나눠 미리 컴파일하고, 그동안 `stage.hold()`로 첫 화면을 미룹니다. 나중에 붙는 지도 바탕과 3D 모델도 컴파일을 마친 뒤 장면에 넣습니다. 유리 같은 투과 재질이 있으면 불투명 물체를 톤 매핑 없이 렌더 타깃에 한 번 더 그리므로(투과 패스), 그 셰이더도 렌더 타깃을 건 상태로 따로 컴파일합니다.
- **장면 준비 나누기**: 반사 환경 계산과 직접 만든 미니어처는 작업 여러 개로 나눠 만들어, 한 작업이 길어지지 않게 합니다(준비가 끝나기 전에 온 프레임·시점 선택은 끝난 뒤 적용).

Lighthouse(모바일 조건, GPU, 3회 중앙값)로 잰 결과입니다. 0.7.0 → 0.7.2는 셰이더 미리 컴파일과 장면 준비 나누기의 효과입니다.

| 화면 | 점수 | TBT | 전체 전송량 |
|---|---|---|---|
| 소개 | 100 | 57 → 22ms | 0.6MB |
| 관제 센터 | 71 → 87 | 2,216 → 500ms | 2.8MB |
| 아벤타도르 상세 | 76 → 93 | 1,078 → 316ms | 3.2MB |

재 볼 때는 프로덕션 빌드를 띄우고 `CHROME_PATH=<Chrome> pnpm dlx lighthouse@13.6.0 <주소> --only-categories=performance --chrome-flags="--headless=new --use-angle=metal --enable-gpu"`처럼 GPU로 그리게 합니다. GPU 없이(SwiftShader) 재면 WebGL 그리기가 메인 스레드 시간에 섞여 TBT가 수 초로 부풀어 비교가 어렵습니다.

## 오프라인

### 인터넷 없이 내 컴퓨터에서 띄우기

화면을 열 때 외부 서버에서 받는 것이 없어, 내 컴퓨터에 띄운 KAO는 인터넷 없이 그대로 돕니다.

- **서울 지도**: 화면을 열 때 OpenStreetMap에서 받지 않습니다. `pnpm build:map`이 미리 만든 `public/maps/seoul.json`(약 780KB)을 앱 서버가 주고, 웹 워커가 도형으로 만들어 three.js로 그립니다(`widgets/fleet-tracker/lib/seoul-map.ts`). 지도 범위는 이 파일에 담은 서울 도심(광화문에서 여의도·반포까지)입니다.
- **글꼴·3D 모델**: `src/app/styles/fonts`, `public/fonts`, `public/models`에 있습니다(외부 CDN 없음).
- **데이터**: `DATABASE_URL`이 없으면 서버가 메모리 저장소를 써(`server/utils/store/index.ts`) 데모 계정으로 로그인하고, 탈것은 서버의 주행 시뮬레이션으로 달립니다.

1. 인터넷이 될 때 `pnpm install`, `pnpm build`를 해 둡니다.
2. 오프라인에서 `pnpm preview`를 실행하고 `http://localhost:3000`을 엽니다.
3. 데모 계정 `operator` / `kao-demo-2026`으로 로그인합니다.
4. `DATABASE_URL` 환경 변수는 비워 둡니다. 있어도 Neon에 닿지 못하면 아래 'Neon이 끊겼을 때'처럼 데모 시뮬레이션으로 대신하지만, 요청마다 접속을 먼저 시도합니다(30초에 한 번).

인터넷이 있어야 하는 것은 처음 설치(`pnpm install`), 웹 푸시 알림(브라우저 회사의 푸시 서버를 거침), Neon DB(`DATABASE_URL`을 쓸 때), 지도 데이터 갱신(`pnpm build:map`은 Overpass 서버에서 받음)입니다.

확인한 방법(1.0.1, 2026-11-20): 운영 빌드 서버를 macOS 샌드박스(`sandbox-exec`, localhost 밖으로 나가는 접속 거부)로 띄우고, 브라우저도 localhost 밖으로 가는 요청을 모두 막은 채 소개 → 로그인 → 관제 센터 → 탈것 상세를 열었습니다. 외부로 나가려던 요청 0건, `seoul.json` 200(779,092바이트), 콘솔 오류 0건이었고, 관제 지도에 도로·한강·지명과 탈것 7대가 그려지고 "실시간 수신 중"으로 표시됐습니다.

이제 같은 확인을 E2E `tests/e2e/offline-network.spec.ts`가 늘 합니다(`pnpm test:e2e`에 포함). `DATABASE_URL` 없이 띄운 운영 빌드에서 localhost 밖 요청을 모두 막고(웹 워커 요청까지 막는 `context.route`) 다음을 봅니다. 화면마다 사이트 안 요청 실패(4xx·5xx 포함)·런타임 오류·사이트 밖으로 나간 요청·axe(WCAG 2.2 AA) 위반이 없어야 합니다.

- 모든 화면: 소개, 로그인, 관제 센터(관제 요원), 탈것 상세, 회원 첫 화면, 회원 탈것 화면, 없는 화면·없는 탈것(404)
- 주요 상태: 데모 계정 버튼으로 로그인·로그아웃, 실시간 수신, 조치 대기열(조치 알림), 따라가기(카메라 시점), 원격 조치 확인 창과 조치 기록, 지표 이력 그래프·기록 표·기간 바꾸기
- 저장소 안의 파일: `seoul.json`, 글꼴(Kode Mono·KaoSans·Orbit이 실제로 읽혔는지), 3D 모델(GLB 200), 로딩 화면의 `.riv`와 Rive WASM

설치 뒤 다시 방문은 `offline.spec.ts`가 봅니다. 처음 방문부터 localhost 밖 요청을 막은 채 서비스 워커가 화면·지도·글꼴을 저장하고, 연결을 끊은 뒤 관제 센터·탈것 화면·소개·로그인을 글꼴과 함께 다시 열며 axe 위반이 없는지 확인합니다.

웹 푸시 알림만은 브라우저 회사의 푸시 서버를 거쳐 인터넷 없이 켤 수 없습니다. `VAPID_*` 키가 없는 로컬 서버는 '위험 알림' 버튼을 숨기고, 위험 문제는 조치 대기열과 화면 낭독기 알림(`role="alert"`)으로 알립니다.

### Neon이 끊겼을 때(배포본)

운영은 Neon을 쓰지만, Neon에 닿지 못하면(네트워크·DNS·Neon 장애·사용 한도) 화면이 비거나 로그인이 막히지 않게 데모 시뮬레이션으로 대신합니다(`server/utils/store/resilient.ts`).

- 저장소: 먼저 Neon에 묻고, 연결 오류면 같은 요청을 메모리 저장소(데모 계정·시간 기반 시뮬레이션)로 처리합니다. 한 번 실패하면 30초 동안은 Neon을 묻지 않고, 그 뒤 첫 요청에서 다시 물어 돌아옵니다. DB가 요청을 읽고 거절한 오류(SQLSTATE 22·23·42)는 대신하지 않고 그대로 던집니다.
- 로그인·세션: 1.4.0까지는 Neon이 끊기면 로그인과 세션 확인이 500이라 들어갈 수 없었습니다. 이제 데모 계정으로 로그인하면 저장소에 두지 않는 서명한 데모 세션(`fallback~…`, 1시간)을 줍니다. 서버리스 인스턴스마다 메모리가 따로라 세션을 메모리에 두면 다른 인스턴스에서 로그아웃된 것처럼 보이기 때문입니다. 로그아웃해도 서버에서 끊을 수 없어 1시간만 둡니다. 원래 DB 세션 쿠키는 확인할 수 없어 로그인하지 않은 것으로 보고, 다시 로그인하게 합니다.
- 안내: 세션 응답·소개 화면 응답의 `demoFallback`이 참이면 머리글 아래에 '관제 DB에 연결할 수 없어 데모 시뮬레이션으로 보여 드립니다'(`role="status"`)를 띄웁니다. 세션 응답은 최근 30초 안에 Neon에 물은 적이 없으면 계정 하나를 기본 키로 찾아 확인합니다.
- 그동안 보낸 원격 조치·로그인 시도 수는 그 인스턴스 메모리에만 남고, Neon이 돌아오면 원래 기록으로 돌아갑니다.
- 검사: `server/api/auth/db-down.test.ts`(닿을 수 없는 `DATABASE_URL`로 로그인·세션), `tests/e2e/db-down.spec.ts`(같은 주소로 운영 빌드를 따로 띄워 안내·데모 로그인·관제 지도·탈것 화면).

### 배포한 사이트를 오프라인에서 열기(서비스 워커)

`public/sw.js`가 웹 푸시와 함께 오프라인 저장을 맡습니다. 앱은 모든 방문자에게 서비스 워커를 등록합니다(`src/app/entrypoint/AppRoot.vue`, `src/shared/lib/offline/`). 개발 서버에서는 등록하지 않습니다(고친 모듈 대신 저장해 둔 옛 파일이 나오지 않게).

| 요청 | 저장 방식 |
|---|---|
| 화면(HTML) | 네트워크 먼저. 받은 화면을 저장하고, 연결이 없으면 저장한 화면을, 저장하지 않은 화면은 `public/offline.html`(저장된 화면 목록, 연결되면 다시 열기)을 줍니다. 응답이 5초 넘게 없으면(Wi-Fi에는 붙었지만 인터넷이 안 될 때 등) 저장한 화면이 있을 때 그것을 먼저 주고, 늦게 온 응답으로 저장본을 갱신합니다(저장본이 없으면 계속 기다림). 앱 안에서 옮긴 화면은 HTML 요청이 없어 앱이 알려 주면 따로 받아 저장합니다(같은 화면은 10분에 한 번). 관제 센터를 저장할 때 그 화면이 잇는 탈것 화면도 미리 저장합니다 |
| 빌드 조각(`/_nuxt/`의 해시 붙은 파일, `builds/meta`, Rive 런타임 WASM) | 저장한 것을 먼저 씁니다(바뀌지 않음). 오래된 것부터 지워 200개까지 |
| 지도·3D 모델·글꼴·아이콘·로딩 화면 Rive 파일(`/rive/`) | 저장한 것을 바로 쓰고 뒤에서 새로 받아 둡니다 |
| API·실시간 스트림·다른 사이트·POST·구간 요청 | 건드리지 않습니다(늘 네트워크) |
| 로그인한 사람의 것(누가 로그인했는지, 마지막 실시간 상태) | `kao-private-v1`에 두고 로그아웃·세션 만료·다른 사람 로그인 때 통째로 지웁니다 |

- 처음 방문한 화면은 서비스 워커가 맡기 전에 받은 자원이 있어, 앱이 이미 받은 자원과 그 뒤에 받는 자원(3D 지도의 three.js 조각 등)을 알려 저장하게 합니다(`performance`의 자원 항목, 2초마다 모아서). 관제 센터는 웹 워커가 받는 지도 데이터도 함께 저장합니다. 화면 이동 로딩 화면(Rive 계기판)은 첫 화면을 다 받은 뒤 화면을 쓰기 시작하면(포인터·키·터치·휠) 또는 15초가 지나면 한가할 때 런타임 조각·WASM·`.riv`를 받으므로 같은 방법으로 저장되어 오프라인에서도 뜹니다(데이터 절약 모드면 받지 않고 가는 진행 막대로 대신, `src/widgets/route-loader/lib/preload.ts`). Nuxt가 이 조각에 거는 `prefetch` 링크는 `nuxt.config.ts`의 `build:manifest` 훅으로 빼 첫 로딩에서 받지 않습니다.
- 화면은 그 HTML에 적힌 빌드 조각과 Nuxt 앱 정보(`builds/meta`, 화면을 열 때 받음)를 모두 저장한 뒤에야 저장합니다. 하나라도 받지 못하면(새로 배포해 옛 조각이 없어진 화면 등) 저장하지 않습니다. 조각 없이 저장한 화면은 오프라인에서 오류 화면이 되므로, 안내 화면이 낫습니다.
- **탈것 화면 미리 저장**: 관제 센터를 저장할 때 그 화면이 잇는 탈것 화면(`/fleet/:id`, 12개까지)도 받아 저장해, 연 적 없는 탈것 화면도 오프라인에서 열립니다. 같은 화면은 10분에 한 번만 받고, 데이터 절약 모드(`navigator.connection.saveData`)면 건너뜁니다. 탈것 화면의 HTML에는 그 화면 조각(`_id_`)이 적혀 있지 않아, 관제 센터가 열릴 때 그 조각과 턴테이블 3D 장면 조각을 미리 받아 둡니다(`preloadRouteComponents`, `preloadShowcaseScene`. 탈것을 누르면 바로 열리는 효과도 있음). 턴테이블의 3D 모델은 연 적 있는 것만 저장되어, 없으면 받지 못했을 때 쓰는 직접 만든 모형으로 보입니다.
- **마지막 실시간 상태**: 관제 센터·탈것 상세는 받은 상태를 10초마다, 연결이 끊기는 순간과 화면을 떠날 때 이 기기에 저장합니다(`useLiveFleet`의 `rememberAs`). 오프라인에서 저장해 둔 화면을 열면 저장한 상태가 더 새것일 때 그것으로 시작해, 화면을 저장한 때가 아니라 끊기기 직전의 위치·지표를 보여 줍니다. 저장한 사람에게만, 7일 안에만 씁니다.
- **로그인한 사람**: 앱은 서비스 워커가 켜진 뒤 로그인한 사람과 그 첫 화면을 알립니다(`set-user`). 다른 사람이 로그인하면 이전 사람의 저장본을 지우고, 오프라인에서 저장본이 없는 `/fleet`(홈 화면 앱의 시작 주소)을 열면 첫 화면으로 보냅니다(회원은 자기 탈것 화면, 서버도 회원의 `/fleet`을 그 화면으로 보냄).
- 오프라인이면 머리글 아래에 안내 문구(`role="status"`)를 띄우고, 앱 안에서 다른 화면으로 옮기면 그 주소를 새로 열어 저장한 화면이나 안내 화면을 받습니다(`src/app/routes/offline-guard.ts`, 앱 안에서 옮기면 화면 데이터를 받지 못해 오류 화면이 됨). 실시간 위치와 원격 조치는 다시 연결되면 이어집니다.
- **로그인해야 보이는 화면**(`/fleet`, `/fleet/:id`)의 저장본은 로그아웃·세션 만료 때 지우고, 세션 유지 기간(7일)이 지나면 쓰지 않습니다. 세션 만료는 스트림 401, 화면 요청의 401·403, 또는 화면 요청이 다른 화면으로 돌려보냈을 때 세션 조회(`/api/auth/session`)에 로그인한 사람이 없는 것으로 압니다(회원의 `/fleet`처럼 세션이 있어도 돌려보내므로 돌려보내기만으로는 지우지 않음). 받거나 저장하는 사이에 로그아웃하면 그 화면은 남기지 않습니다(저장을 마친 뒤에도 다시 확인).
- 저장 방식을 바꾸면 `sw.js`의 `CACHE_VERSION`을, `offline.html`을 바꾸면 `OFFLINE_PAGE_REVISION`을 올립니다. 저장소 이름·저장한 때 헤더·기한은 `src/shared/lib/offline/`·`offline.html`과 같아야 합니다(단위 테스트가 확인).

## 명령

| 명령 | 내용 |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm preview` | 개발 서버(`http://localhost:3000`) / 프로덕션 빌드 / 빌드 결과 실행 |
| `pnpm lint` / `pnpm lint:fsd` / `pnpm typecheck` | ESLint / Steiger(FSD) / 타입 검사 |
| `pnpm test` / `pnpm test:e2e` | 단위·컴포넌트 테스트 / 프로덕션 빌드의 E2E·접근성 검사(아래 테스트) |
| `pnpm storybook` | 공통 UI·엔티티·기능 컴포넌트 스토리(`http://localhost:6006`) |
| `pnpm db:migrate` | `DATABASE_URL`이 있으면 스키마 적용·데모 계정 맞추기([배포](deploy.md)) |
| `pnpm build:models` | `assets-src/`의 Sketchfab 원본을 `public/models/*.glb`로 변환(위 미니어처) |
| `pnpm build:map` | OpenStreetMap으로 서울 지도 데이터와 주행 경로 만들기(위 서울 지도, `--fetch`면 원본부터 다시 받음) |
| `pnpm live:demo` | 실차 장치 흉내. 측정값·GPS를 보내고 받은 명령에 응답(`--vehicle`, `--fault`, `--detour`, [실차 연결](integration.md#데모-장치)) |
| `pnpm device` | 실차 장치 토큰 만들기·목록·폐기(`add --vehicle <id> [--webhook <https 주소>]`, `list`, `revoke <id>`, 운영 DB) |
| `pnpm icons` | 파비콘(`public/favicon.svg`)으로 `favicon.ico`(16·32·48)·iPhone 홈 화면 아이콘(180)·웹 앱·알림 아이콘(192·512·마스크·흰 배지)을, README 첫 화면 사진으로 공유 미리보기(1200×630)를 만들기. 파비콘을 바꾸면 꼭 다시 실행 |

## 테스트

| 명령 | 내용 |
|---|---|
| `pnpm test` | Vitest(happy-dom): 시뮬레이션(같은 시각 같은 결과, 조치 흐름, 이력, 제한 구간 적분이 처음부터 다시 적분한 값과 같음·제한 조치가 쌓여도 빠름), 실시간 스트림(gzip 플러시, 다시 연결, 세션 만료, 숨긴 탭), 경로 좌표 변환(왕복, 길이), 지도 도형(차분 부호화, 띠의 마이터 이음, 구멍 있는 다각형, 건물 면 방향과 색, 가장자리 흐림), 이름표 겹침 피하기, 실차 연동(실측 문제 열기·해결, 명령 응답·응답 없음, GPS 바퀴 수, 메모리 저장소로 수신부터 해결까지), 세션 서명·비밀번호·저장소, 공통 UI·그래프(ECharts 옵션: 데이터·기준선·상태 구간·aria·확대, 표 대체, 키보드), 로그인 폼, 원격 조치(확인·더블 클릭·실패·회원 화면·실측 문제 안내), 조치 기록·화면 낭독기 알림, 블랙홀 배경의 WebGL 컨텍스트 복구, 오프라인 저장(서비스 워커를 가짜 저장소·네트워크로 돌려 화면·조각·지도 저장 방식, 조각을 못 받으면 화면을 저장하지 않음, 탈것 화면 미리 저장·데이터 절약 모드, 기한·로그아웃·세션 만료·다른 사람 로그인 때 지우기, 회원의 첫 화면으로 보내기, 맡지 않는 요청), 마지막 실시간 상태 저장·복원 |
| `pnpm test:e2e` | Playwright: 프로덕션 빌드(`pnpm build` 먼저)를 데스크톱·모바일에서 검사. axe(WCAG 2.2 AA 태그), 가로 넘침, 원격 조치 흐름, 로그인·권한, 404. 화면 검사는 3D 모델 요청을 막고(`tests/e2e/fixtures.ts`), 실제 모델 로드는 `models.spec.ts`에서 따로 확인. 블랙홀 배경이 실제 WebGL 컨텍스트를 잃었다 되찾으면 다시 그리는지(`event-horizon.spec.ts`). 실차 연동(`live.spec.ts`)은 탈것 하나를 실차 신호로 바꾸므로 다른 검사가 끝난 뒤 `live` 프로젝트로 돎. 서비스 워커는 막고 돌고(서비스 워커가 맡은 요청은 `page.route`로 가로챌 수 없음), `offline-network.spec.ts`는 localhost 밖 요청을 모두 막고 DB 없이 모든 화면·axe를 확인(인터넷 없이 로컬에서 띄우기), `offline.spec.ts`만 서비스 워커를 켜서 오프라인으로 다시 열기(끊기기 직전 상태)·미리 저장한 탈것 화면·안내 화면·회원의 첫 화면·로그아웃 때 지우기를 확인(3D 모델은 서비스 워커가 보내는 요청도 막는 `context.route`로 막음) |

axe를 통과해도 KWCAG 2.2를 모두 만족하는 것은 아니므로 새 화면은 키보드, 화면 낭독기, 정지 기능을 직접 확인합니다.

## CI

`.github/workflows/ci.yml`은 `pnpm check`의 단계를 작업으로 나눠 부릅니다. 로컬에서 `pnpm check` 하나로 CI와 같은 검사를 모두 돌릴 수 있습니다(`scripts/check.mjs`, 단계만 고르려면 `pnpm check unit build`).

| 단계 | 내용 |
|---|---|
| `static` | ESLint, Steiger(FSD), `nuxt typecheck` |
| `unit` | Vitest + 커버리지(`@vitest/coverage-v8`, `vitest.config.ts`). 로직 계층(시뮬레이션, 경고·위험 기준과 원격 조치 상태, 세션·시도 제한·DB 대체 저장소, 크론 판정)은 줄·분기·함수·문장 80%, 전체는 도입할 때 잰 값(줄 68·분기 63·함수 69·문장 67%) 아래로 내려가면 실패. CI는 커버리지 표를 작업 요약(`$GITHUB_STEP_SUMMARY`)에 씀 |
| `build` | `nuxt build`, Storybook 빌드 |
| `size` | size-limit 번들 예산(gzip, `.size-limit.js`): 첫 화면(소개 HTML이 받는 JS·CSS) 104 kB, 3D 관제 지도(three.js 조각) 185 kB, ECharts 조각 205 kB, Rive 런타임 조각 92 kB, Rive WASM 993 kB. 조각 이름에 해시만 있어 `scripts/size-entries.mjs`가 운영 빌드 서버의 소개 HTML과 조각 내용으로 묶음을 찾음 |
| `e2e` | Playwright 데스크톱·모바일(axe 포함), 마지막 조각에서 실차 연동(`live`). `--shard=1/2`처럼 나눠 돌림 |
| `visual` | 시각 회귀(아래). Linux에서만 |
| `lighthouse` | Lighthouse CI(`lighthouserc.cjs`): 소개 화면을 데스크톱으로 세 번 재어 중간값으로 성능·접근성·권장 사항·SEO 모두 100점. 모바일(CPU 4배 느리게)도 재어 기록만 함(성능 90~96점, 남은 것은 Vue 하이드레이션·첫 배치 작업). 결과는 `.lighthouseci`에만 둠(`--upload.target=filesystem`). 점수 표를 작업 요약에 씀 |

CI 작업: `changes`(문서 `docs/`·`*.md`만 바뀌면 검사를 건너뜀) → `static`·`unit`·`build`(동시에) → `build`가 만든 `.output`·`storybook-static`을 결과물로 넘겨 `e2e`(두 조각)·`visual`·`lighthouse`가 다시 씀 → 저장소 보호 규칙의 필수 검사 `check`가 모두 통과(또는 건너뜀)했는지 봅니다. 같은 브랜치에 새로 푸시하면 이전 실행을 취소합니다(`concurrency`).

- 캐시: pnpm 저장소(`setup-node`), 빌드(`.nuxt`·`.output`·`storybook-static`, 빌드에 들어가는 파일의 해시가 같으면 빌드를 건너뜀), Playwright 브라우저(`~/.cache/ms-playwright`, 버전별. 맞으면 시스템 의존성만 설치). 원격 캐시는 쓰지 않습니다.
- 실패할 때만 결과물(E2E 트레이스·스크린숏, 시각 회귀 차이 이미지, 커버리지, Lighthouse 보고서)을 올리고 7일 둡니다. 빌드 결과물은 작업끼리 넘기는 용도로 하루만 둡니다.
- E2E는 CI에서 브라우저 2개만 동시에 띄웁니다(GPU 없이 WebGL을 CPU로 그리므로, 코어가 많은 기기에서 `CI=1`로 돌려도 GitHub CI와 같은 조건이 되게). 의존성의 빌드 스크립트는 `pnpm-workspace.yaml`의 `allowBuilds`에 허용한 것만 실행됩니다.

### 시각 회귀

`tests/visual/`의 `*.visual.ts`를 `VISUAL=1`일 때만 넣는 Playwright 프로젝트(`visual-desktop`, `visual-mobile`)로 돌립니다. 소개·로그인·404·관제 센터·탈것 상세(데스크톱·모바일)와 Storybook의 모든 스토리(데스크톱)를 `toHaveScreenshot`으로 기준 이미지(`tests/visual/__screenshots__/<프로젝트>/`)와 견줍니다.

- 움직이는 것은 멈추거나 가립니다: 동작 줄이기, CSS 애니메이션 끔, 캔버스(three.js·Rive·블랙홀 배경)는 촬영 스타일(`tests/visual/screenshot.css`)로 숨기고 그 자리를 가림, ECharts·시계·속도·지표·건수·상태 배지·지도 이름표도 가림. 관제 센터·탈것 화면은 실시간 스트림을 끊어 서버가 그린 상태에서 멈추고 보이는 영역만 찍습니다.
- 기준 이미지는 Linux CI가 만든 것입니다. 글꼴 렌더링이 운영체제마다 달라 macOS에서는 `pnpm check`가 이 단계를 건너뜁니다(`--force-visual`로 강제).
- 화면을 바꿨으면 CI의 `visual` 작업이 실패하며 올린 결과물(`visual-diff`)에서 `…-actual.png`를 확인하고 기준 이미지로 바꿔 넣습니다. 기준 이미지가 없을 때도 같은 방법으로 만듭니다.

### 첫 화면 성능(Lighthouse로 찾은 것)

- GPU 없는 기기(CI 러너, 저사양 기기)에서는 WebGL 컨텍스트를 만드는 일 자체가 CPU로 초기화해 1초 넘게 주 스레드를 막습니다. 소개 화면의 블랙홀 배경은 첫 사용(포인터·키·터치·휠) 또는 15초 뒤 한가할 때 셰이더를 시작하고(`whenIdleAfterFirstUse`, `@shared/lib`), 확인용 컨텍스트(`isWebGLAvailable`)를 따로 만들지 않습니다. 턴테이블·관제 지도는 화면 가까이 올 때 확인합니다.
- `NuxtLink` 미리 받기는 포인터·초점 때만 합니다(`nuxt.config.ts`의 `experimental.defaults.nuxtLink.prefetchOn`). 보이기만 해도 받으면 화면 조각을 실행해 첫 로딩을 막습니다.
- 한글 나머지 글자 조각 CSS(@font-face 수백 개)는 첫 사용 뒤 붙입니다. 첫 화면 아래 장은 `content-visibility: auto`로 화면 가까이 올 때 배치합니다.

### 부하 측정(로컬만)

`pnpm build` 뒤 `pnpm load:test`(`scripts/load-test.mjs`)가 DB 없이 운영 빌드를 빈 포트에 띄우고 데모 계정으로 API와 실시간 스트림에 동시에 요청합니다. CI와 운영 주소에는 쓰지 않습니다(운영 DB에 부하를 주지 않게). 옵션: `--concurrency=20 --requests=400 --streams=50 --seconds=15`.

1.4.2에서 잰 값(Apple Silicon, 다른 작업으로 부하가 큰 상태, 동시 20·요청 400·스트림 50개 15초): 오류 0. `/api/showroom` 초당 1,919(p95 28ms), `/api/auth/session` 2,546(p95 37ms), `/api/fleet` 3,143(p95 12ms), 지표 이력 60분 1,630(p95 28ms). 스트림 50개 모두 연결, 스트림마다 초당 2.07개 이벤트(0.5초 간격, p95 517ms).
