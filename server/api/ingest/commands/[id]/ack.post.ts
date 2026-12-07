// [파일 설명] POST /api/ingest/commands/:id/ack — 차량이 명령을 적용했는지 알려 줍니다.
// 본문: { "vehicleId": "kao-0001", "result": "applied" | "failed", "message": "실패 이유(선택)" }. 파일 이름의 [id]가 주소의 :id입니다.
import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { invalidateLiveCaches } from '../../../../utils/fleet'
import { authenticateIngest, vehicleIdFor } from '../../../../utils/devices'
import { findIngestVehicle } from '../../../../utils/ingest'
import { useStore } from '../../../../utils/store'

interface Body {
  vehicleId?: unknown
  result?: unknown
  message?: unknown
}

export default defineEventHandler(async (event) => {
  const principal = await authenticateIngest(event)
  const body = await readBody<Body>(event)
  const vehicle = findIngestVehicle(vehicleIdFor(principal, body?.vehicleId))
  if (body?.result !== 'applied' && body?.result !== 'failed') {
    throw createError({ statusCode: 422, message: 'result는 applied 또는 failed로 보내 주세요.' })
  }
  // 메시지는 200자까지만 저장합니다(긴 입력으로 DB를 채우지 못하게).
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 200) || null : null
  const now = Date.now()
  const outcome = await useStore().ackCommand({
    id: getRouterParam(event, 'id') ?? '',
    vehicleId: vehicle.id,
    ack: { at: now, result: body.result, message },
    now,
  })
  // 없는 명령은 404, 이미 끝난 명령은 409(충돌)
  if (outcome === 'missing') throw createError({ statusCode: 404, message: '이 탈것에 보낸 명령을 찾지 못했습니다. 명령 id를 확인해 주세요.' })
  if (outcome === 'closed') {
    throw createError({ statusCode: 409, message: '이미 응답했거나 응답 시간(2분)이 지난 명령입니다. 관제 센터가 다시 보낸 명령을 확인해 주세요.' })
  }
  // 같은 인스턴스의 관제 화면에 바로 보이도록 기억해 둔 값을 버립니다.
  invalidateLiveCaches()
  return { ok: true, id: getRouterParam(event, 'id'), result: body.result }
})
