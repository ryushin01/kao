// [파일 설명] 로그인 요청 컴포저블. 연속 클릭 잠금·오류 문구 처리는 공용 useLockedRequest가 맡고, 여기서는 무엇을 보낼지만 정합니다.
import { login as requestLogin } from '@shared/api'
import type { LoginRequest, SessionUser } from '@shared/api'
import { useLockedRequest } from '@shared/lib'

// send: 테스트·스토리에서 가짜 요청으로 바꿀 수 있게 받습니다. onSuccess: 로그인한 사람을 받아 화면을 옮깁니다.
interface Options {
  send?: (body: LoginRequest) => Promise<{ user: SessionUser }>
  onSuccess?: (user: SessionUser) => void | Promise<void>
}

/** 로그인 요청을 보내는 mutate와 상태(isPending·error)를 돌려줍니다. 성공하면 화면을 떠나므로 실패했을 때만 잠금을 풉니다. */
export function useLogin({ send = requestLogin, onSuccess }: Options = {}) {
  return useLockedRequest({
    send,
    // 서버 응답 { user }에서 사람만 꺼내 넘깁니다.
    onSuccess: ({ user }) => onSuccess?.(user),
    fallbackError: '로그인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  })
}
