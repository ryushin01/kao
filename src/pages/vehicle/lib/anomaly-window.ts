// [파일 설명] 모델에 넣을 입력(최근 값 창)을 만드는 순수 함수입니다. 학습 스크립트(scripts/train-anomaly.mjs)도 같은 규칙을 씁니다.
import type { MetricReading } from '@shared/api'

/** 0.5초마다 받는 값 32개 = 최근 16초를 한 창으로 봅니다(학습과 화면이 같은 값을 씁니다). */
export const WINDOW = 32
/** 이 값보다 크게 벗어난 값은 잘라 둡니다(센서가 튀어도 오차가 한없이 커지지 않게). */
const CLIP = 2

/**
 * 지표 값을 '경고선까지 얼마나 왔는지'로 바꿉니다. 0은 가장 안전한 끝(min 또는 max), 1은 경고선입니다.
 * 지표마다 단위와 범위가 달라도 한 모델이 같은 눈금으로 볼 수 있게 합니다(정규화). 경고선이 없는 지표는 보지 않습니다(null).
 */
export function toUnit(reading: Pick<MetricReading, 'value' | 'min' | 'max' | 'warn' | 'direction'>): number | null {
  const { value, min, max, warn, direction } = reading
  if (warn === null) return null
  const span = direction === 'high' ? warn - min : max - warn
  if (span <= 0) return null
  const unit = direction === 'high' ? (value - min) / span : (max - value) / span
  return Math.max(-CLIP, Math.min(CLIP, unit))
}

/** 지표마다 최근 값을 WINDOW개까지 모읍니다. 가득 찬 창만 모델에 넣습니다. */
export function createWindows() {
  const buffers = new Map<string, number[]>()
  return {
    push(key: string, unit: number) {
      const buffer = buffers.get(key) ?? []
      buffer.push(unit)
      // 오래된 값부터 버려 늘 최근 32개만 둡니다.
      if (buffer.length > WINDOW) buffer.shift()
      buffers.set(key, buffer)
    },
    full(): Array<{ key: string; window: number[] }> {
      // 복사본([...b])을 넘겨 바깥에서 바꿔도 버퍼가 망가지지 않게 합니다.
      return [...buffers].filter(([, b]) => b.length === WINDOW).map(([key, b]) => ({ key, window: [...b] }))
    },
    clear() {
      buffers.clear()
    },
  }
}
