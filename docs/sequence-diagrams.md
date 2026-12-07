# 시퀀스 다이어그램

KAO의 주요 흐름을 순서대로 그렸습니다. 구성과 권한은 [아키텍처](ARCHITECTURE.md), 엔드포인트는 [서버 API](API.md), 실차 형식은 [실차 연결](integration.md)에 있습니다. GitHub는 Mermaid 블록을 그림으로 보여 줍니다.

## 1. 로그인과 화면 접근

비밀번호를 확인하기 전에 시도 수를 먼저 올리고(동시에 몰려도 제한을 넘지 않게), 세션은 서명한 쿠키로 줍니다. DB가 끊겼거나 DB 없는 공개 데모면 저장소 대신 서명만으로 확인하는 데모 세션(1시간)을 줍니다.

```mermaid
sequenceDiagram
  autonumber
  actor U as 사용자
  participant B as 브라우저(LoginForm)
  participant M as 라우트 미들웨어(auth-guard)
  participant A as POST /api/auth/login
  participant S as 저장소(Neon 또는 메모리)

  U->>B: 데모 계정 버튼 또는 아이디·비밀번호
  B->>A: { login, password } (같은 출처만)
  A->>S: reserveLoginAttempt(아이디+주소, 주소)
  S-->>A: 15분 창의 시도 수
  alt 제한을 넘음
    A-->>B: 429 + Retry-After(900)
  else 제한 안
    A->>S: findUserByLogin
    A->>A: scrypt 확인(없는 아이디는 가짜 해시로 같은 시간)
    alt 틀림
      A-->>B: 401
    else 맞음
      A->>S: 시도 수 되돌리기, createSession(토큰의 SHA-256)
      Note over A,S: 넣는 사이 DB가 끊기면 서명한 데모 세션으로 바꿈
      A-->>B: Set-Cookie kao_session=<토큰>.<서명>, { user }
      B->>M: /fleet 또는 ?redirect= 주소로 이동
      M->>M: 역할 확인(관제 요원은 /fleet, 회원은 자기 탈것)
    end
  end
```

## 2. 실시간 관제와 연결 복구

첫 프레임은 서버 렌더링으로 HTML에 실어 보내고, 브라우저는 SSE로 0.5초마다 바꿉니다. 서버는 50초마다 스트림을 닫고 EventSource가 1초 뒤 다시 붙습니다.

```mermaid
sequenceDiagram
  autonumber
  participant P as 관제 화면(useLiveFleet)
  participant F as GET /api/fleet
  participant St as GET /api/fleet/stream
  participant E as 시뮬레이션 엔진(시간의 순수 함수)
  participant DB as 저장소(조치·실측값, 1.5초 기억)

  P->>F: useFetch(서버 렌더링)
  F->>DB: 오늘 조치·최근 측정값·실측 문제
  F->>E: computeFrame(now, 기록)
  F-->>P: 첫 프레임(HTML에 실림)
  P->>St: new EventSource
  loop 0.5초마다(50초 동안)
    St->>E: frameFor(user, now)
    St-->>P: event: frame (gzip, 앞 프레임 참조로 수백 바이트)
  end
  St-->>P: 50초 뒤 닫음 → 1초 뒤 자동 재연결
  alt 401(세션 끝)·5xx로 영영 닫힘
    P->>F: 현재 프레임 다시 받기(1·2·4·8·16·30초 간격)
    alt 401
      P->>P: 이 기기 데이터 지우고 /login?redirect=지금 화면
    else 성공
      P->>St: 스트림 다시 열기
    end
  end
  Note over P: 탭을 60초 넘게 숨기면 닫고, 다시 보이면 바로 이어 받음
```

## 3. 원격 조치(시뮬레이션 문제와 실측 문제)

```mermaid
sequenceDiagram
  autonumber
  actor O as 관제 요원
  participant R as RemoteActionPanel
  participant A as POST /api/vehicles/:id/actions
  participant DB as 저장소
  participant W as 제조사 웹훅
  participant D as 실차 장치

  O->>R: 조치 버튼
  R->>O: <dialog> 확인
  O->>R: 명령 보내기(연속 클릭은 잠금으로 막음)
  R->>A: { issueId, action }
  A->>A: requireUser(operator), checkAction
  A->>DB: insertAction(같은 문제의 두 번째 조치는 거절 → 409)
  alt 실측 문제
    A->>W: 서명한 명령(X-KAO-Signature, https·공인 주소만)
    A-->>R: 기록과 바뀐 탈것(조치 중: 차량 응답 대기)
    D->>DB: GET /api/ingest/commands 또는 측정값 응답으로 받아 감
    D->>DB: POST /api/ingest/commands/:id/ack (applied·failed)
    Note over DB: 2분 안에 응답이 없거나 실패면 문제를 다시 열어 다른 조치를 보낼 수 있음
  else 시뮬레이션 문제
    A-->>R: 기록과 바뀐 탈것(차량이 잠시 뒤 적용한 것으로 계산)
  end
  R->>R: applyAction으로 스트림보다 먼저 화면에 반영
```

## 4. 실차 측정값 수신

```mermaid
sequenceDiagram
  autonumber
  participant D as 실차 장치(OBD-II·트래커·데모 장치)
  participant T as POST /api/ingest/telemetry
  participant I as recordTelemetry
  participant DB as 저장소
  participant Pu as 웹 푸시

  D->>T: Bearer 장치 토큰, { metrics, lat, lng, at }
  T->>T: 토큰 확인(SHA-256 비교), 지표 key·GPS 범위 검사
  T->>I: 측정값
  I->>I: GPS를 경로 위 위치로(150m 넘으면 경로 밖)
  I->>DB: 측정값 저장, 기준을 넘으면 실측 문제 열기·등급 올리기
  I-->>T: 차량이 적용할 명령
  T->>Pu: 30초에 한 번 위험 알림 검사
  T-->>D: { ok, at, commands }
```

## 5. 위험 알림(웹 푸시)

```mermaid
sequenceDiagram
  autonumber
  participant C as 크론 워커(5분)
  participant K as KV GATE
  participant N as GET /api/cron/notify
  participant DB as 저장소
  participant PS as 브라우저 푸시 서비스
  participant SW as 서비스 워커(sw.js)

  C->>K: 구독 없음 기억이 있는가?
  alt 1시간 안에 구독 0이었음(한국 시간 4시대 제외)
    C-->>C: 부르지 않음(Neon이 잠들 수 있게)
  else
    C->>N: Authorization: Bearer CRON_SECRET
    N->>DB: 구독 수 확인 → 위험 등급 열린 문제 계산
    N->>DB: 문제·구독마다 한 번만 기록
    N->>PS: VAPID 서명한 암호화 푸시(8초 마감)
    PS->>SW: push 이벤트
    SW->>SW: 알림 표시(tag = 문제 id, 같은 문제는 하나로)
    N-->>C: { sent, issues, subscriptions, pruned }
  end
```

## 6. 오프라인

```mermaid
sequenceDiagram
  autonumber
  participant P as 앱(AppRoot·offline.ts)
  participant SW as 서비스 워커
  participant Cs as Cache Storage
  participant Net as 네트워크

  P->>SW: register(/sw.js)
  P->>SW: save-page(지금 화면 + 이미 받은 자원)
  SW->>Net: 화면 HTML 받기
  SW->>Cs: kao-pages-v1에 저장
  P->>SW: set-user(로그인한 사람, 첫 화면)
  P->>Cs: 마지막 실시간 프레임(kao-private-v1, 10초마다·끊기는 순간)
  Note over P,Net: 연결이 끊김
  P->>P: 화면 이동은 앱 안이 아니라 주소를 새로 엶(offline-guard)
  P->>SW: GET /fleet/kao-0001
  SW->>Cs: 저장본 찾기
  Cs-->>SW: 화면 HTML
  SW-->>P: 저장한 화면(없으면 offline.html)
  P->>Cs: 마지막 프레임이 더 새것이면 그것으로 시작
  Note over P,Cs: 로그아웃·다른 사람 로그인 때 로그인 화면 저장본과 kao-private-v1을 지움
```
