// 탈것 지표 이상 징후 모델을 시뮬레이션 데이터로 학습해 public/models/anomaly/에 저장합니다.
// 최근 16초(값 32개)를 보고 '30초 안에 경고선을 넘을 확률'을 맞히는 작은 분류 모델입니다.
// 실행: pnpm train:anomaly (몇 분 걸림, 결과 파일은 커밋)
// 시뮬레이션은 시간의 순수 함수라 지난 시각의 값을 원하는 만큼 다시 계산할 수 있습니다(computeHistory).
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import * as tf from '@tensorflow/tfjs-core'
import '@tensorflow/tfjs-backend-cpu'
import * as layers from '@tensorflow/tfjs-layers'

const OUT = 'public/models/anomaly'
const STEP = 500 // 실시간 수신 간격(ms)
const SAMPLES_PER_METRIC = 4000
const LOOKAHEAD = 60 // 경고선을 넘기 전 몇 칸(30초) 안을 '이상 직전'으로 볼지

// 같은 결과가 나오도록 고정한 난수
let seed = 20261205
const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32

const vite = await createServer({
  configFile: false,
  root: process.cwd(),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
  resolve: { alias: { '@shared': `${process.cwd()}/src/shared` } },
})
const engine = await vite.ssrLoadModule('/server/utils/sim/engine.ts')
const { VEHICLE_SPECS } = await vite.ssrLoadModule('/server/utils/fleet-specs.ts')
const { toUnit, WINDOW } = await vite.ssrLoadModule('/src/pages/vehicle/lib/anomaly-window.ts')

const END = Date.UTC(2026, 10, 30)
const RANGE = 21 * 86_400_000
const normal = []
const preWarn = []
for (const vehicle of VEHICLE_SPECS) {
  for (const metric of vehicle.metrics) {
    if (metric.warn === null || metric.key === 'speed') continue
    for (let i = 0; i < SAMPLES_PER_METRIC; i += 1) {
      const from = Math.floor((END - RANGE * rand()) / STEP) * STEP
      const history = engine.computeHistory({
        vehicleId: vehicle.id,
        metricKey: metric.key,
        from,
        to: from + (WINDOW + LOOKAHEAD - 1) * STEP,
        points: WINDOW + LOOKAHEAD,
        actions: [],
      })
      if (!history) continue
      const values = history.samples.map((s) => s.value)
      const states = values.map((v) => engine.metricState(metric, v))
      const window = values.slice(0, WINDOW).map((value) => toUnit({ ...metric, value }))
      if (window.some((u) => u === null)) continue
      const nowNominal = states.slice(0, WINDOW).every((s) => s === 'nominal')
      const soon = states.slice(WINDOW).some((s) => s !== 'nominal')
      if (nowNominal && !soon) normal.push(window)
      else if (nowNominal && soon) preWarn.push(window)
    }
  }
}
await vite.close()
console.log(`정상 창 ${normal.length}개, 경고 30초 전 창 ${preWarn.length}개`)

// 두 묶음을 각각 80%로 학습, 20%로 평가합니다. 이상 직전 창이 훨씬 적어 학습 때 같은 비율이 되도록 반복해 씁니다.
const shuffle = (a) => a.sort(() => rand() - 0.5)
shuffle(normal)
shuffle(preWarn)
const nCut = Math.floor(normal.length * 0.8)
const pCut = Math.floor(preWarn.length * 0.8)
const trainPos = preWarn.slice(0, pCut)
const repeat = Math.max(1, Math.floor(nCut / Math.max(1, pCut) / 2))
const trainX = [...normal.slice(0, nCut), ...Array.from({ length: repeat }, () => trainPos).flat()]
const trainY = [...normal.slice(0, nCut).map(() => 0), ...Array.from({ length: repeat * trainPos.length }, () => 1)]

const model = layers.sequential()
model.add(layers.layers.dense({ inputShape: [WINDOW], units: 32, activation: 'relu' }))
model.add(layers.layers.dense({ units: 16, activation: 'relu' }))
model.add(layers.layers.dense({ units: 1, activation: 'sigmoid' }))
model.compile({ optimizer: tf.train.adam(0.003), loss: 'binaryCrossentropy' })
const x = tf.tensor2d(trainX)
const y = tf.tensor2d(trainY, [trainY.length, 1])
await model.fit(x, y, {
  epochs: 30,
  batchSize: 256,
  shuffle: true,
  verbose: 0,
  callbacks: {
    onEpochEnd: (epoch, logs) => {
      if ((epoch + 1) % 5 === 0) console.log(`학습 ${epoch + 1}/30 손실 ${logs.loss.toFixed(4)}`)
    },
  },
})

const predict = (windows) => (windows.length ? tf.tidy(() => Array.from(model.predict(tf.tensor2d(windows)).dataSync())) : [])
const normalP = predict(normal.slice(nCut))
const preP = predict(preWarn.slice(pCut))
// 기준값: 정상인데 울리는 비율이 1% 이하가 되는 가장 낮은 확률
const sorted = [...normalP].sort((a, b) => a - b)
const threshold = Math.max(0.5, sorted[Math.floor(sorted.length * 0.99)])
const falseAlarm = normalP.filter((p) => p >= threshold).length / Math.max(1, normalP.length)
const caught = preP.filter((p) => p >= threshold).length / Math.max(1, preP.length)
console.log(
  `기준 확률 ${threshold.toFixed(3)} · 정상인데 울림 ${(falseAlarm * 100).toFixed(2)}% · 경고 30초 전에 잡음 ${(caught * 100).toFixed(1)}% (평가 정상 ${normalP.length}개, 이상 직전 ${preP.length}개)`,
)
const holdout = normalP
const preErr = preP

mkdirSync(OUT, { recursive: true })
await model.save(
  tf.io.withSaveHandler(async (artifacts) => {
    writeFileSync(`${OUT}/weights.bin`, Buffer.from(artifacts.weightData))
    writeFileSync(
      `${OUT}/model.json`,
      JSON.stringify({
        format: 'layers-model',
        generatedBy: artifacts.generatedBy,
        convertedBy: null,
        modelTopology: artifacts.modelTopology,
        weightsManifest: [{ paths: ['weights.bin'], weights: artifacts.weightSpecs }],
      }),
    )
    return { modelArtifactsInfo: { dateSaved: new Date(), modelTopologyType: 'JSON' } }
  }),
)
writeFileSync(
  `${OUT}/meta.json`,
  JSON.stringify(
    {
      window: WINDOW,
      lookaheadSeconds: (LOOKAHEAD * STEP) / 1000,
      threshold: Number(threshold.toFixed(4)),
      evaluation: {
        normalWindows: holdout.length,
        falseAlarmRate: Number(falseAlarm.toFixed(4)),
        preWarnWindows: preErr.length,
        preWarnCaughtRate: Number(caught.toFixed(4)),
      },
    },
    null,
    2,
  ) + '\n',
)
console.log(`${OUT}에 저장했습니다.`)
