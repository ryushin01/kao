// [파일 설명] 탈것 지표의 최근 흐름을 모아 TensorFlow.js 모델로 '곧 경고선을 넘을지'를 계산하는 컴포저블입니다.
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { MetricReading } from '@shared/api'
import { loadDetector } from '../lib/anomaly-detector'
import type { Detector } from '../lib/anomaly-detector'
import { createWindows, toUnit } from '../lib/anomaly-window'

/** 지표 하나의 예측 결과 */
export interface MetricRisk {
  key: string
  label: string
  /** 앞으로 lookahead초 안에 경고선을 넘을 확률(0~1) */
  probability: number
  /** 지금은 기준 안이지만 곧 경고선을 넘을 흐름 */
  flagged: boolean
}

/** useAnomalyWatch의 선택 값(테스트에서 load를 가짜로 바꿈) */
export interface AnomalyWatchOptions {
  load?: () => Promise<Detector>
  /** 몇 번 받을 때마다 계산할지(0.5초 × 4 = 2초) */
  every?: number
}

/**
 * 탈것 지표의 최근 흐름을 모아 TensorFlow.js 모델로 '곧 경고선을 넘을지'를 계산합니다.
 * start()를 부르기 전에는 모델을 받지 않습니다(화면 가까이 왔을 때 부름).
 */
export function useAnomalyWatch(metrics: () => readonly MetricReading[], { load = loadDetector, every = 4 }: AnomalyWatchOptions = {}) {
  // 모델 상태: 아직(idle) → 받는 중 → 준비됨 / 실패
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const risks = shallowRef<MetricRisk[]>([])
  // 화면 낭독기에 읽어 줄 새 경고 문장
  const announcement = ref('')
  const lookahead = ref(30)
  const windows = createWindows()
  let detector: Detector | null = null
  let received = 0
  // 지난번에 경고한 지표(같은 경고를 되풀이하지 않으려고 기억)
  let flaggedBefore = new Set<string>()

  // 모델을 받고 첫 계산을 합니다. 두 번 불러도 한 번만 받습니다.
  async function start() {
    if (status.value !== 'idle') return
    status.value = 'loading'
    try {
      detector = await load()
      lookahead.value = detector.meta.lookaheadSeconds
      status.value = 'ready'
      evaluate()
    } catch {
      status.value = 'error'
    }
  }

  // 가득 찬 창들을 모델에 넣어 지표별 확률을 계산합니다.
  function evaluate() {
    if (!detector) return
    const readings = new Map(metrics().map((metric) => [metric.key, metric]))
    // 지금 화면에 있는 지표의 창만 넣습니다.
    const full = windows.full().filter(({ key }) => readings.has(key))
    const probabilities = detector.predict(full.map(({ window }) => window))
    const threshold = detector.meta.threshold
    risks.value = full.map(({ key }, i) => {
      const reading = readings.get(key)!
      const probability = probabilities[i] ?? 0
      // 이미 경고·위험인 지표는 '곧 넘을 흐름'이 아니라 이미 넘은 것이므로 표시하지 않습니다.
      return { key, label: reading.label, probability, flagged: probability >= threshold && reading.state === 'nominal' }
    })
    // 새로 감지된 지표만 화면 낭독기에 알립니다(매번 같은 문장을 되풀이하지 않게).
    const flaggedNow = new Set(risks.value.filter((risk) => risk.flagged).map((risk) => risk.key))
    const fresh = risks.value.filter((risk) => risk.flagged && !flaggedBefore.has(risk.key))
    if (fresh.length) announcement.value = `${fresh.map((risk) => risk.label).join(', ')}: ${lookahead.value}초 안에 경고선을 넘을 흐름입니다.`
    flaggedBefore = flaggedNow
  }

  // 지표가 바뀔 때마다(0.5초) 창에 값을 넣고, every번마다 계산합니다. immediate: 지금 값부터 넣습니다.
  const stop = watch(
    metrics,
    (list) => {
      for (const metric of list) {
        // 속도는 경고선이 없는 관찰 지표라 넣지 않습니다.
        if (metric.key === 'speed') continue
        const unit = toUnit(metric)
        if (unit !== null) windows.push(metric.key, unit)
      }
      received += 1
      if (received % every === 0) evaluate()
    },
    { immediate: true },
  )
  // 화면을 떠나면 지켜보기를 멈춥니다.
  onBeforeUnmount(stop)

  return { status, risks, announcement, lookahead, start }
}
