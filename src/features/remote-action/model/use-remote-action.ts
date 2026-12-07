import { sendRemoteAction } from '@shared/api'
import type { RemoteActionRequest, RemoteActionResponse } from '@shared/api'
import { useLockedRequest } from '@shared/lib'

export interface RemoteActionVariables extends RemoteActionRequest {
  vehicleId: string
}

interface Options {
  send?: (vehicleId: string, body: RemoteActionRequest) => Promise<RemoteActionResponse>
  onSuccess?: (response: RemoteActionResponse) => void
}

export function useRemoteAction({ send = sendRemoteAction, onSuccess }: Options = {}) {
  return useLockedRequest({
    send: ({ vehicleId, issueId, action }: RemoteActionVariables) => send(vehicleId, { issueId, action }),
    onSuccess,
    fallbackError: '명령을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  })
}
