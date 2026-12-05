import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import type { MetricReading } from '@shared/api'
import { loadDetector } from '../lib/anomaly-detector'
import type { Detector } from '../lib/anomaly-detector'
import { createWindows, toUnit } from '../lib/anomaly-window'

export interface MetricRisk {
  key: string
  label: string
  /** 앞으로 lookahead초 안에 경고선을 넘을 확률(0~1) */
  probability: number
  /** 지금은 기준 안이지만 곧 경고선을 넘을 흐름 */
  flagged: boolean
}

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
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const risks = shallowRef<MetricRisk[]>([])
  const announcement = ref('')
  const lookahead = ref(30)
  const windows = createWindows()
  let detector: Detector | null = null
  let received = 0
  let flaggedBefore = new Set<string>()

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

  function evaluate() {
    if (!detector) return
    const readings = new Map(metrics().map((metric) => [metric.key, metric]))
    const full = windows.full().filter(({ key }) => readings.has(key))
    const probabilities = detector.predict(full.map(({ window }) => window))
    const threshold = detector.meta.threshold
    risks.value = full.map(({ key }, i) => {
      const reading = readings.get(key)!
      const probability = probabilities[i] ?? 0
      return { key, label: reading.label, probability, flagged: probability >= threshold && reading.state === 'nominal' }
    })
    // 새로 감지된 지표만 화면 낭독기에 알립니다(매번 같은 문장을 되풀이하지 않게).
    const flaggedNow = new Set(risks.value.filter((risk) => risk.flagged).map((risk) => risk.key))
    const fresh = risks.value.filter((risk) => risk.flagged && !flaggedBefore.has(risk.key))
    if (fresh.length) announcement.value = `${fresh.map((risk) => risk.label).join(', ')}: ${lookahead.value}초 안에 경고선을 넘을 흐름입니다.`
    flaggedBefore = flaggedNow
  }

  const stop = watch(
    metrics,
    (list) => {
      for (const metric of list) {
        if (metric.key === 'speed') continue
        const unit = toUnit(metric)
        if (unit !== null) windows.push(metric.key, unit)
      }
      received += 1
      if (received % every === 0) evaluate()
    },
    { immediate: true },
  )
  onBeforeUnmount(stop)

  return { status, risks, announcement, lookahead, start }
}
