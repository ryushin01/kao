// [파일 설명] 원격 조치 명령 요청 컴포저블. 성공하면 그 문제는 '조치 중'으로 바뀌어 다시 보낼 일이 없으므로 실패했을 때만 잠금을 풉니다.
import { sendRemoteAction } from '@shared/api'
import type { RemoteActionRequest, RemoteActionResponse } from '@shared/api'
import { useLockedRequest } from '@shared/lib'

/** mutate에 넘기는 값: 요청 본문(issueId·action)과 탈것 id */
export interface RemoteActionVariables extends RemoteActionRequest {
  vehicleId: string
}

interface Options {
  send?: (vehicleId: string, body: RemoteActionRequest) => Promise<RemoteActionResponse>
  onSuccess?: (response: RemoteActionResponse) => void
}

/** 원격 조치를 보내는 mutate와 상태를 돌려줍니다. */
export function useRemoteAction({ send = sendRemoteAction, onSuccess }: Options = {}) {
  return useLockedRequest({
    // 탈것 id는 주소에, 나머지는 본문에 넣도록 나눠 보냅니다.
    send: ({ vehicleId, issueId, action }: RemoteActionVariables) => send(vehicleId, { issueId, action }),
    onSuccess,
    fallbackError: '명령을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  })
}
