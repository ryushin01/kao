// 번들 크기 예산(size-limit, gzip). pnpm check size가 scripts/size-entries.mjs로 묶음을 찾은 뒤 잽니다.
// TensorFlow.js 예산은 1.5.0에서 잰 170.1 kB를 1 kB 단위로 올린 것입니다(새 조각, 첫 화면에는 넣지 않음).
// 예산은 1.4.2에서 잰 값(103.54·184.13·204.17·91.15·992.38 kB)을 1 kB 단위로 올린 것입니다. 넘으면 무엇이 늘었는지 확인하고, 늘려야 하면 PR에 까닭을 적습니다.
import { readFileSync } from 'node:fs'

const entries = JSON.parse(readFileSync('.cache/size-entries.json', 'utf8'))

export default [
  { name: '첫 화면(소개, JS·CSS)', path: entries.first, gzip: true, limit: '104 kB' },
  { name: '3D 관제 지도(three.js 조각)', path: entries.three, gzip: true, limit: '185 kB' },
  { name: '지표 이력 그래프(ECharts 조각)', path: entries.echarts, gzip: true, limit: '205 kB' },
  { name: '로딩 화면(Rive 런타임 조각)', path: entries.rive, gzip: true, limit: '92 kB' },
  { name: 'AI 이상 징후 예측(TensorFlow.js 조각, 탈것 화면에서만)', path: entries.tfjs, gzip: true, limit: '171 kB' },
  // Rive WASM은 1.7.1에서 @rive-app/canvas 2.61.0으로 올리며 잰 1028.5 kB를 1 kB 단위로 올린 것입니다(런타임 파일 자체가 커짐, 로딩 화면에서만 받음).
  { name: '로딩 화면(Rive WASM)', path: '.output/public/_nuxt/rive.*.wasm', gzip: true, limit: '1029 kB' },
]
