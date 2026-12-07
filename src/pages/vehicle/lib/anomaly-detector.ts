// [파일 설명] AI 이상 징후 모델(TensorFlow.js)을 불러와 예측 함수를 만드는 코드입니다.
// 모델은 scripts/train-anomaly.mjs가 학습해 public/models/anomaly에 커밋한 작은 신경망입니다. 이 기기(브라우저)에서 계산하므로 서버 비용이 없습니다.
// 텐서(tensor): 숫자 배열을 여러 차원으로 묶은 TensorFlow의 기본 자료형. tensor2d는 [창 수, 32] 모양의 표입니다.
import { WINDOW } from './anomaly-window'

/** 모델 정보(meta.json) */
export interface AnomalyMeta {
  /** 한 창의 값 개수(32)와 예측하는 미래 시간(초) */
  window: number
  lookaheadSeconds: number
  /** 이 확률 이상이면 '곧 경고선을 넘을 흐름'으로 봅니다(학습 때 정상 창의 99%가 이 아래). */
  threshold: number
}

/** 불러온 예측기 */
export interface Detector {
  meta: AnomalyMeta
  /** 창마다 '앞으로 lookaheadSeconds초 안에 경고선을 넘을 확률'(0~1) */
  predict(windows: number[][]): number[]
}

// 모델 파일 주소(서비스 워커가 오프라인용으로 저장하는 /models/ 아래)
export const MODEL_URL = '/models/anomaly/model.json'
export const META_URL = '/models/anomaly/meta.json'

// 한 번만 불러오려고 진행 중인 Promise를 기억합니다(여러 패널이 동시에 불러도 한 번).
let loading: Promise<Detector> | null = null

/**
 * TensorFlow.js와 모델을 처음 쓸 때만 받습니다(첫 화면 묶음에 넣지 않음). 모델은 아주 작아 CPU 백엔드로 충분하고,
 * WebGL 백엔드를 싣지 않아 묶음도 작습니다. 파일은 /models/ 아래라 서비스 워커가 오프라인용으로 저장합니다.
 * fetchJson은 테스트에서 가짜로 바꿉니다.
 */
export function loadDetector(fetchJson: (url: string) => Promise<unknown> = (url) => fetch(url).then((r) => r.json())): Promise<Detector> {
  // ??=: 아직 없을 때만 만들어 넣습니다. (async () => {…})()는 만들자마자 실행하는 비동기 함수입니다.
  loading ??= (async () => {
    // 필요한 세 조각을 동시에 받습니다(세 번째는 CPU 백엔드를 등록만 하는 import).
    const [tf, layers] = await Promise.all([import('@tensorflow/tfjs-core'), import('@tensorflow/tfjs-layers'), import('@tensorflow/tfjs-backend-cpu')])
    await tf.setBackend('cpu')
    // 모델 구조·가중치와 모델 정보를 동시에 받습니다.
    const [model, meta] = await Promise.all([layers.loadLayersModel(MODEL_URL), fetchJson(META_URL)])
    const parsed = parseMeta(meta)
    return {
      meta: parsed,
      predict(windows: number[][]) {
        if (!windows.length) return []
        // tf.tidy: 안에서 만든 텐서를 끝나면 모두 지워 메모리가 새지 않게 합니다.
        return tf.tidy(() => {
          const output = model.predict(tf.tensor2d(windows, [windows.length, WINDOW]))
          const tensor = Array.isArray(output) ? output[0]! : output
          // dataSync: 결과 텐서를 보통 숫자 배열로 꺼냅니다(작은 모델이라 동기로 충분).
          return Array.from(tensor.dataSync())
        })
      },
    }
    // 실패하면 다음에 다시 시도할 수 있게 비웁니다.
  })().catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

/** meta.json을 확인합니다(형식이 다르면 모델을 쓰지 않음). 바깥 파일은 믿지 않고 unknown으로 받아 하나씩 검사합니다. */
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
