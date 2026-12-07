// [파일 설명] GET /api/auth/session — 지금 로그인한 사람, 웹 푸시 공개 키, DB 대체(데모) 여부를 알려 줍니다. 화면의 useSession이 부릅니다.
import { defineEventHandler, setResponseHeader } from 'h3'
import type { SessionResponse } from '../../../src/shared/api/contract'
import { pushPublicKey } from '../../utils/push'
import { readSessionUser } from '../../utils/session'
import { checkStoreDegraded } from '../../utils/store'

export default defineEventHandler(async (event): Promise<SessionResponse> => {
  // 사람마다 다른 응답이라 공유 캐시(CDN)·브라우저 캐시에 두지 않습니다.
  setResponseHeader(event, 'cache-control', 'private, no-store')
  const user = await readSessionUser(event)
  // DB 대체 여부는 최근 30초 안에 DB를 물은 적이 없으면 한 번 물어 확인합니다.
  return { user, pushPublicKey: pushPublicKey(), demoFallback: await checkStoreDegraded() }
})
