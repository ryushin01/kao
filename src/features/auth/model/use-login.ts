import { login as requestLogin } from '@shared/api'
import type { LoginRequest, SessionUser } from '@shared/api'
import { useLockedRequest } from '@shared/lib'

interface Options {
  send?: (body: LoginRequest) => Promise<{ user: SessionUser }>
  onSuccess?: (user: SessionUser) => void | Promise<void>
}

export function useLogin({ send = requestLogin, onSuccess }: Options = {}) {
  return useLockedRequest({
    send,
    onSuccess: ({ user }) => onSuccess?.(user),
    fallbackError: '로그인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  })
}
