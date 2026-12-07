// [파일 설명] "한 번만 보내야 하는 요청"(로그인, 원격 조치)을 보내는 Vue 컴포저블입니다.
// 버튼을 빠르게 두 번 누르면 isPending이 화면에 반영되기 전(다음 렌더 전)에 두 번째 요청이 나갈 수 있습니다.
// 그래서 화면 상태(isPending)와 별개로, 즉시 바뀌는 보통 변수(locked)로 한 번 더 막습니다.
import { ref } from 'vue'

/** useLockedRequest에 넘기는 값 */
export interface LockedRequestOptions<Input, Result> {
  /** 실제로 요청을 보내는 함수(input을 받아 Promise로 결과를 돌려줌) */
  send: (input: Input) => Promise<Result>
  /** 성공했을 때 부를 함수(예: 화면 이동). 이 함수가 끝날 때까지 isPending을 유지합니다. */
  onSuccess?: (result: Result) => void | Promise<void>
  /** 던진 값이 Error가 아니라 안내 문구를 꺼낼 수 없을 때 보일 문장 */
  fallbackError: string
}

/**
 * 보내는 함수 mutate와 화면 상태 isPending·error를 돌려줍니다.
 * 성공하면 보통 화면이 바뀌거나(로그인) 같은 요청을 다시 보낼 일이 없어(원격 조치) 잠금을 풀지 않고, 실패했을 때만 풉니다.
 */
export function useLockedRequest<Input, Result>({ send, onSuccess, fallbackError }: LockedRequestOptions<Input, Result>) {
  // ref: 값이 바뀌면 그 값을 쓰는 화면이 다시 그려지는 반응형 상자. 템플릿에서 버튼을 끄는 데 씁니다.
  const isPending = ref(false)
  // 화면에 보일 오류 문장(없으면 null)
  const error = ref<string | null>(null)
  // 반응형이 아닌 보통 변수. 대입 즉시 바뀌어 같은 틱 안의 두 번째 클릭도 막습니다.
  let locked = false

  async function mutate(input: Input) {
    // 이미 보냈으면 아무것도 하지 않습니다.
    if (locked) return
    locked = true
    isPending.value = true
    error.value = null
    try {
      // await: Promise가 끝날 때까지 이 함수만 잠시 멈추고 브라우저는 다른 일을 계속합니다.
      const result = await send(input)
      await onSuccess?.(result)
    } catch (cause) {
      // 실패했으니 다시 누를 수 있게 잠금을 풉니다.
      locked = false
      // 서버가 보낸 안내 문구(Error.message)를 그대로 보여 줍니다.
      error.value = cause instanceof Error ? cause.message : fallbackError
    } finally {
      // finally는 성공·실패와 상관없이 마지막에 실행됩니다.
      isPending.value = false
    }
  }

  return { mutate, isPending, error }
}
