// [파일 설명] POST /api/push/subscriptions — 브라우저의 웹 푸시 구독을 저장합니다. 브라우저 푸시 서비스 주소만 받아 임의 주소로 요청을 보내게 만들 수 없습니다(SSRF 방지).
import { createError, defineEventHandler, readBody } from 'h3'
import { isPushEndpoint } from '../../utils/push'
import { assertSameOrigin, requireUser } from '../../utils/session'
import { useStore } from '../../utils/store'

interface Body {
  endpoint?: unknown
  keys?: { p256dh?: unknown; auth?: unknown }
}

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<Body>(event)
  const endpoint = body?.endpoint
  const p256dh = body?.keys?.p256dh
  const auth = body?.keys?.auth
  if (typeof endpoint !== 'string' || !isPushEndpoint(endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string') {
    throw createError({ statusCode: 400, message: '알림 구독 정보가 올바르지 않습니다. 브라우저의 푸시 서비스 주소만 받습니다.' })
  }
  await useStore().savePushSubscription({ endpoint, p256dh, auth, userId: user.id })
  return { ok: true }
})
