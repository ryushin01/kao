# 디자인 시스템

토큰은 `src/app/styles/tokens.css`(CSS 사용자 지정 속성), 공용 UI는 `src/shared/ui`, 확인은 Storybook(`pnpm storybook`)입니다. 검은 공허(`#000`)와 진홍(`#8b0000`)을 브랜드로 하는 어두운 HUD 스타일입니다(`color-scheme: dark`).

## 토큰

| 구분     | 토큰                                                         | 값·쓰임                                                                                 |
| :------- | :----------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| 브랜드   | `--color-void`, `--color-crimson`, `--color-crimson-deep`    | `#000`, `#8b0000`, `#3a0000`. 진홍은 글자에 쓰면 대비가 2:1이라 면·선·그래픽에만 씁니다 |
| 글자색   | `--color-text`, `--color-text-muted`, `--color-crimson-text` | `#f2efea`, `#a9a29c`, `#ff5c4d`(검은 바탕 위 대비 6.9:1)                                |
| 바탕     | `--color-surface`, `--color-surface-raised`                  | `#070505`, `#0e0909`                                                                    |
| 선       | `--color-line`, `--color-line-strong`                        | 흰색 14%, 30%                                                                           |
| 상태     | `--color-nominal`, `--color-warning`, `--color-critical`     | `#9fe0b8`, `#f5b544`, `#ff5c4d`(정상·경고·위험은 색만이 아니라 글자로도 알림)           |
| 글꼴     | `--font-sans`, `--font-title`, `--font-mono`                 | 본문 Kode Mono Variable·KaoSans, 제목 Orbit, 모노는 시스템 모노                         |
| 간격     | `--space-1` ~ `--space-24`                                   | 0.25rem ~ 6rem                                                                          |
| 레이아웃 | `--gutter`, `--content-max`, `--header-height`               | `clamp(1rem, 4vw, 3rem)`, `88rem`, `4rem`                                               |
| 모션     | `--ease-out`                                                 | `cubic-bezier(0.16, 1, 0.3, 1)`                                                         |

글꼴은 모두 저장소 파일(`pnpm fonts`로 만든 부분 글꼴)이라 CDN 없이 뜹니다.

## 공용 UI(`@shared/ui`)

| 컴포넌트       | 내용                                                                                    |
| :------------- | :-------------------------------------------------------------------------------------- |
| `hud-button`   | 버튼(`variant`: primary·ghost, `size`: md·sm, `pressed`로 `aria-pressed`)               |
| `hud-panel`    | HUD 패널                                                                                |
| `status-badge` | 정상·경고·위험 배지(색과 글자 함께)                                                     |
| `line-chart`   | 지표 이력 그래프(ECharts, 키보드로 시각 이동하는 슬라이더, 같은 값을 보여 주는 기록 표) |

도메인 UI는 `src/entities/vehicle/ui`(`metric-readout`, `vehicle-card`)에 있습니다. 클래스 이름은 BEM(`block__element--modifier`)입니다.

## 접근성 기준

WCAG 2.2와 KWCAG 2.2를 따릅니다. 네이티브 요소를 먼저 쓰고, 텍스트 대비 4.5:1, 초점 표시, 조작 크기 24×24px 이상을 지킵니다. 알림은 처음부터 있는 `aria-live` 영역의 내용만 바꿉니다. 자동 검사는 `eslint-plugin-vuejs-accessibility` recommended(`pnpm lint`)와 Playwright의 axe(WCAG 2.2 AA 태그, `tests/e2e/a11y.spec.ts`)입니다. 라벨은 `for`+`id` 연결이나 입력칸 감싸기 중 하나면 충분하도록 `label-has-for`의 `required`만 `some`으로 설정했습니다.

## 스타일 검사

CSS와 `.vue`의 `<style>`은 Stylelint(`stylelint-config-standard` + `stylelint-config-recommended-vue`, `.stylelintrc.json`)와 Prettier로 검사합니다. 클래스 이름 규칙은 BEM에 맞춰 두었습니다.
