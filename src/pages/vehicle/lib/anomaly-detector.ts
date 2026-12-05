import { WINDOW } from './anomaly-window'

export interface AnomalyMeta {
  window: number
  lookaheadSeconds: number
  /** 이 확률 이상이면 '곧 경고선을 넘을 흐름'으로 봅니다(학습 때 정상 창의 99%가 이 아래). */
  threshold: number
}

export interface Detector {
  meta: AnomalyMeta
  /** 창마다 '앞으로 lookaheadSeconds초 안에 경고선을 넘을 확률'(0~1) */
  predict(windows: number[][]): number[]
}

export const MODEL_URL = '/models/anomaly/model.json'
export const META_URL = '/models/anomaly/meta.json'

let loading: Promise<Detector> | null = null

/**
 * TensorFlow.js와 모델을 처음 쓸 때만 받습니다(첫 화면 묶음에 넣지 않음). 모델은 아주 작아 CPU 백엔드로 충분하고,
 * WebGL 백엔드를 싣지 않아 묶음도 작습니다. 파일은 /models/ 아래라 서비스 워커가 오프라인용으로 저장합니다.
 */
export function loadDetector(fetchJson: (url: string) => Promise<unknown> = (url) => fetch(url).then((r) => r.json())): Promise<Detector> {
  loading ??= (async () => {
    const [tf, layers] = await Promise.all([import('@tensorflow/tfjs-core'), import('@tensorflow/tfjs-layers'), import('@tensorflow/tfjs-backend-cpu')])
    await tf.setBackend('cpu')
    const [model, meta] = await Promise.all([layers.loadLayersModel(MODEL_URL), fetchJson(META_URL)])
    const parsed = parseMeta(meta)
    return {
      meta: parsed,
      predict(windows: number[][]) {
        if (!windows.length) return []
        return tf.tidy(() => {
          const output = model.predict(tf.tensor2d(windows, [windows.length, WINDOW]))
          const tensor = Array.isArray(output) ? output[0]! : output
          return Array.from(tensor.dataSync())
        })
      },
    }
  })().catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

/** meta.json을 확인합니다(형식이 다르면 모델을 쓰지 않음). */
export function parseMeta(value: unknown): AnomalyMeta {
  if (typeof value !== 'object' || value === null) throw new Error('이상 징후 모델 정보가 없습니다.')
  const fields = new Map(Object.entries(value))
  const window = fields.get('window')
  const lookaheadSeconds = fields.get('lookaheadSeconds')
  const threshold = fields.get('threshold')
  if (window !== WINDOW || typeof lookaheadSeconds !== 'number' || typeof threshold !== 'number' || threshold <= 0 || threshold >= 1) {
    throw new Error('이상 징후 모델 정보의 형식이 맞지 않습니다.')
  }
  return { window: WINDOW, lookaheadSeconds, threshold }
}
