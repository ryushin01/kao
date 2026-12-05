import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as tf from '@tensorflow/tfjs-core'
import '@tensorflow/tfjs-backend-cpu'
import * as layers from '@tensorflow/tfjs-layers'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseMeta } from './anomaly-detector'
import { WINDOW } from './anomaly-window'

const dir = resolve(__dirname, '../../../../public/models/anomaly')
const meta = parseMeta(JSON.parse(readFileSync(`${dir}/meta.json`, 'utf8')))
let model: layers.LayersModel

beforeAll(async () => {
  await tf.setBackend('cpu')
  const json = JSON.parse(readFileSync(`${dir}/model.json`, 'utf8'))
  const weights = readFileSync(`${dir}/weights.bin`)
  model = await layers.loadLayersModel(
    tf.io.fromMemory({
      modelTopology: json.modelTopology,
      weightSpecs: json.weightsManifest[0].weights,
      weightData: weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.byteLength),
    }),
  )
})

const predict = (window: number[]) =>
  tf.tidy(() => {
    const output = model.predict(tf.tensor2d([window], [1, WINDOW]))
    return (Array.isArray(output) ? output[0]! : output).dataSync()[0]!
  })

describe('저장소에 넣은 이상 징후 모델', () => {
  it('meta.json이 16초 창·30초 예측·0과 1 사이 기준 확률을 담고 있습니다', () => {
    expect(meta).toMatchObject({ window: WINDOW, lookaheadSeconds: 30 })
    expect(meta.threshold).toBeGreaterThan(0)
    expect(meta.threshold).toBeLessThan(1)
  })

  it('경고선(1)을 향해 빠르게 올라가는 흐름은 기준 확률을 넘고, 평소처럼 잔잔한 흐름은 넘지 않습니다', () => {
    const rising = Array.from({ length: WINDOW }, (_, i) => 0.55 + (0.42 * i) / (WINDOW - 1))
    const calm = Array.from({ length: WINDOW }, (_, i) => 0.55 + (i % 2 ? 0.01 : -0.01))
    expect(predict(rising)).toBeGreaterThanOrEqual(meta.threshold)
    expect(predict(calm)).toBeLessThan(meta.threshold)
  })
})

describe('parseMeta', () => {
  it('형식이 다른 정보는 받지 않습니다', () => {
    expect(() => parseMeta(null)).toThrow()
    expect(() => parseMeta({ window: 16, lookaheadSeconds: 30, threshold: 0.5 })).toThrow()
    expect(() => parseMeta({ window: WINDOW, lookaheadSeconds: 30, threshold: 2 })).toThrow()
  })
})
