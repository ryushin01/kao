// [파일 설명] GET /api/fleet/stream — 0.5초마다 프레임을 보내는 실시간 관제 스트림(SSE). 브라우저가 받으면 gzip으로 보냅니다(server/utils/event-stream.ts).
import { defineEventHandler } from 'h3'
import { openEventStream } from '../../utils/event-stream'
import { frameFor } from '../../utils/fleet'
import { maybeNotify } from '../../utils/push'
import { requireUser } from '../../utils/session'

// 프레임 간격(ms)
const FRAME_INTERVAL = 500
/** 서버리스 함수 최대 실행 시간보다 먼저 닫습니다. EventSource가 1초 뒤 다시 연결합니다(retry). */
const STREAM_LIFETIME = 50_000

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const stream = openEventStream(event)
  const openedAt = Date.now()
  // 앞 프레임을 아직 보내는 중이면 이번 주기는 건너뜁니다(밀려 쌓이지 않게).
  let busy = false
  // 연결마다 실패 횟수(로그를 한 번만 남기려고)
  let failures = 0

  const push = async () => {
    if (busy) return
    busy = true
    try {
      const now = Date.now()
      if (now - openedAt > STREAM_LIFETIME) {
        clearInterval(timer)
        await stream.close()
        return
      }
      await stream.push('frame', JSON.stringify(await frameFor(user, now)))
      // 스트림이 도는 동안 위험 알림 주기가 되었으면 함께 보냅니다(크론이 늦어도 알림이 나가게).
      maybeNotify(now)
    } catch (error) {
      // 한 번 실패해도 다음 주기에 다시 보냅니다. 운영에서 원인을 볼 수 있게 연결마다 처음 한 번만 남깁니다.
      if (failures === 0) console.error('[fleet/stream] 프레임을 보내지 못했습니다:', error)
      failures += 1
    } finally {
      busy = false
    }
  }

  // 클라이언트가 끊으면 타이머를 멈춥니다. 첫 프레임은 기다리지 않고 바로 보냅니다.
  const timer = setInterval(push, FRAME_INTERVAL)
  stream.onClosed(() => clearInterval(timer))
  void push()
  return stream.send()
})
