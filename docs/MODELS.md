# 3D 모델 교체하기

탈것 미니어처(탈것 상세의 턴테이블, 관제 지도의 차량)를 직접 구한 glTF 모델로 바꾸는 방법입니다. 저장소 맨 위 `custom-models/` 폴더에 파일을 넣고 다시 빌드하면 바로 적용됩니다. 목록이나 코드를 손으로 고치지 않습니다.

## 교체할 수 있는 모델

파일 이름은 모델 id여야 합니다(다른 이름은 무시합니다).

| 모델 id                 | 탈것                           | 기본 표현                 |
| ----------------------- | ------------------------------ | ------------------------- |
| `genesis-g80`           | Genesis G80 (세단)             | `public/models/` GLB      |
| `lamborghini-aventador` | Lamborghini Aventador (슈퍼카) | `public/models/` GLB      |
| `ducati-panigale-v4s`   | Ducati Panigale V4 S (이륜차)  | `public/models/` GLB      |
| `strida-lt`             | STRiDA LT (자전거)             | Three.js로 직접 만든 모형 |
| `genesis-essentia`      | Genesis Essentia (전기차)      | `public/models/` GLB      |
| `renault-arkana`        | Renault Arkana (SUV)           | `public/models/` GLB      |
| `toyota-alphard`        | Toyota Alphard (MPV)           | `public/models/` GLB      |

## 넣는 방법

```text
custom-models/
├── genesis-g80.glb            # 파일 하나짜리: <모델 id>.glb 또는 <모델 id>.gltf(데이터 내장)
├── genesis-g80.json           # (선택) 맞춤 설정
├── genesis-g80.LICENSE.txt    # 출처·라이선스 기록
└── renault-arkana/            # .bin·텍스처가 따로 있는 .gltf는 <모델 id> 폴더째로
    ├── scene.gltf
    ├── scene.bin
    ├── textures/…
    └── license.txt
```

- `.glb`와 `.gltf` 모두 됩니다. 폴더째 넣을 때는 폴더 안의 `.gltf`(또는 `.glb`) 하나를 쓰고, 그 파일이 가리키는 `.bin`·텍스처(`.png`·`.jpg`·`.jpeg`·`.webp`)를 같은 폴더에서 찾습니다(Sketchfab의 glTF 내려받기를 그대로 풀어 넣으면 됨).
- 같은 id로 바로 아래 파일과 폴더가 둘 다 있으면 바로 아래 파일을 씁니다.
- 넣은 뒤: 개발 중이면 `pnpm dev`가 폴더를 보고 있어 새로고침하면 됩니다(새 파일이 안 보이면 개발 서버를 다시 켭니다). 배포는 PR로 `main`에 병합하면 `deploy.yml`이 빌드하며 함께 올립니다. 이 Mac에서 직접 올릴 때는 `pnpm deploy:cf`. 로컬 확인은 `pnpm build && pnpm preview`.
- 모델 파일은 빌드 때 해시 이름으로 `/_nuxt/`에 들어가고, 서비스 워커가 한 번 받은 모델을 오프라인용으로 저장합니다.

## 대체 동작

- 폴더에 모델이 없으면 지금처럼 기본 표현(위 표)을 씁니다.
- 파일이 망가졌거나 읽지 못하면 개발자 도구 콘솔에 `[KAO] custom-models/<id> 읽기 실패`와 원인을 남기고 기본 GLB를, 그것도 없으면 직접 만든 모형을 씁니다. 모델을 받는 동안에도 직접 만든 모형이 먼저 보입니다.
- 교체 모델은 턴테이블과 관제 지도에 같은 파일을 씁니다(기본 모델처럼 가벼운 `.lite.glb`를 따로 두지 않음).

## 크기·방향·위치 맞춤

화면이 알아서 맞춥니다.

1. **방향**: KAO는 +x가 앞, +y가 위입니다. glTF의 기본은 +y 위, +z 앞이라, 모델의 긴 수평 축이 z면 90도 돌려 +z를 +x로 보냅니다.
2. **크기**: 돌린 뒤의 긴 수평 축(전장)을 그 탈것의 실제 전장(m)에 맞춰 같은 비율로 키우거나 줄입니다. 전장은 기본 모델 값(G80 4.995, 아벤타도르 4.868, 파니갈레 2.11, 에센시아 4.6, 아르카나 4.545, 알파드 4.995, STRiDA 1.14)입니다.
3. **위치**: 바닥을 y=0에, 가운데를 원점에 둡니다.

맞지 않으면 `custom-models/<모델 id>.json`으로 고칩니다(모든 항목 선택, 잘못된 값은 무시).

```json
{ "rotateY": 180, "length": 5.0, "leans": false }
```

- `rotateY`: 자동 맞춤 뒤 위축으로 더 돌릴 각도(도). 앞뒤가 바뀌어 보이면 `180`, 옆을 보면 `90`·`-90`.
- `length`: 맞출 전장(m).
- `leans`: 굽은 길에서 차체를 기울일지(이륜차는 기본 `true`).

모델이 누워 있으면(위가 +z 등) 화면에서 고치지 않으므로 Blender 등에서 +y가 위가 되게 바꿔 내보냅니다.

### 바퀴와 도장 색 (선택)

- 노드 이름이 `wheel_0`, `wheel_1` …이고 원점이 바퀴 축 중심이면 속도에 맞춰 굴러갑니다. 없으면 바퀴는 멈춰 있습니다.
- 재질의 `extras`에 `"kaoPaint": true`가 있으면 그 재질을 탈것의 도장 색으로 칠합니다. 없으면 모델의 원래 색을 씁니다. 기본 모델은 `scripts/build-models.mjs`가 이 두 가지를 만들어 넣으므로, 손이 많이 가도 같게 하려면 그 스크립트의 `MODELS`에 설정을 더해 `pnpm build:models <id>`로 `public/models/`를 다시 만드는 길도 있습니다([개발 가이드](DEVELOPMENT.md#실제-3d-모델-g80-aventador-panigale-essentia-arkana-alphard)).

## 용량과 압축

- 파일 하나는 Cloudflare Workers 정적 자원 한도(25MiB)보다 작아야 배포됩니다. 화면이 빨리 뜨려면 모델 하나를 5MB 안쪽으로 권합니다(기본 모델은 1~3MB).
- 줄이기: `npx @gltf-transform/cli optimize 원본.glb custom-models/<id>.glb --compress meshopt --texture-compress webp --texture-size 2048`
- 압축은 **meshopt만** 읽습니다. Draco 압축과 KTX2(Basis) 텍스처는 읽지 못해 기본 모델로 대체되므로 쓰지 않습니다(위 명령처럼 `--compress meshopt`를 꼭 붙임).

## 출처·라이선스

- 모델 옆에 `<모델 id>.LICENSE.txt`(폴더째 넣었으면 그 폴더의 `license.txt`)로 원작자·주소·라이선스를 남깁니다.
- 공개 배포하면 README의 [출처](../README.md#출처) 표에도 원작자·라이선스를 더합니다(CC BY 등은 출처 표시가 조건). 바닥글의 출처 링크가 이 표로 옵니다.

## 안 되는 것

- 새 탈것 종류 추가(모델 id는 위 일곱 개로 정해져 있음)
- Draco·KTX2 압축, 애니메이션 재생
- 등록 차량마다 다른 모델(같은 모델 id의 차량은 모두 같은 모델)
