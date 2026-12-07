// [파일 설명] GET /api/fleet — 로그인한 사람이 볼 수 있는 탈것의 현재 프레임(관제 요원은 전체, 회원은 자기 탈것). 화면의 첫 렌더와 스트림 복구에 씁니다.
import { defineEventHandler, setResponseHeader } from 'h3'
import { frameFor } from '../../utils/fleet'
import { requireUser } from '../../utils/session'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  setResponseHeader(event, 'cache-control', 'private, no-store')
  return frameFor(user)
})
