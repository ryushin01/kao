// [파일 설명] DELETE /api/push/subscriptions — 이 사람의 웹 푸시 구독 하나를 지웁니다(다른 사람의 구독은 지우지 못함).
import { createError, defineEventHandler, readBody } from 'h3'
import { assertSameOrigin, requireUser } from '../../utils/session'
import { useStore } from '../../utils/store'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  const user = await requireUser(event)
  const body = await readBody<{ endpoint?: unknown }>(event)
  if (typeof body?.endpoint !== 'string') throw createError({ statusCode: 400, message: 'endpoint가 필요합니다.' })
  await useStore().deletePushSubscription(body.endpoint, user.id)
  return { ok: true }
})
