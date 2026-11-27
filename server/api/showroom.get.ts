import { defineEventHandler, setResponseHeader } from 'h3'
import type { ShowroomResponse } from '../../src/shared/api/contract'
import { todaysActions } from '../utils/fleet'
import { computeFrame } from '../utils/sim/engine'
import { storeDegraded } from '../utils/store'

/**
 * 로그인하지 않은 소개 화면용: 모델·도장과 열린 문제 수만 보여 줍니다(위치·회원 정보 제외).
 * 실차 측정값은 로그인한 사람에게만 보여 주므로 여기서는 시뮬레이션만 씁니다.
 */
export default defineEventHandler(async (event): Promise<ShowroomResponse> => {
  const now = Date.now()
  const frame = computeFrame({ now, actions: await todaysActions(now) })
  setResponseHeader(event, 'cache-control', 'public, max-age=5')
  return {
    vehicles: frame.vehicles.map(({ id, modelId, kind, maker, model, paint, speed, metrics }) => ({ id, modelId, kind, maker, model, paint, speed, metrics })),
    summary: {
      vehicles: frame.vehicles.length,
      open: frame.vehicles.flatMap((vehicle) => vehicle.issues).filter((issue) => issue.status === 'open').length,
    },
    // 오늘 조치 기록을 읽으며 DB에 닿는지 알게 됩니다(기록은 1.5초 기억하므로 그 사이엔 지난 결과).
    demoFallback: storeDegraded(),
  }
})
