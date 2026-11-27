import { defineEventHandler, setResponseHeader } from 'h3'
import type { SessionResponse } from '../../../src/shared/api/contract'
import { pushPublicKey } from '../../utils/push'
import { readSessionUser } from '../../utils/session'
import { checkStoreDegraded } from '../../utils/store'

export default defineEventHandler(async (event): Promise<SessionResponse> => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  const user = await readSessionUser(event)
  return { user, pushPublicKey: pushPublicKey(), demoFallback: await checkStoreDegraded() }
})
