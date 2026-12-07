// [파일 설명] POST /api/auth/logout — 이 세션만 서버에서 지우고 쿠키를 지웁니다(데모 계정은 여러 사람이 함께 써 다른 세션은 그대로).
import { defineEventHandler } from 'h3'
import { assertSameOrigin, endSession } from '../../utils/session'

export default defineEventHandler(async (event) => {
  assertSameOrigin(event)
  await endSession(event)
  return { ok: true }
})
