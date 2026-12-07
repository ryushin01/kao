// [파일 설명] 컴포넌트가 화면에 붙어 있는 동안만 이벤트 리스너를 걸어 두는 Vue 컴포저블입니다.
// '컴포저블'은 setup 안에서 부르는 use로 시작하는 함수로, 상태와 생명주기(onMounted 등)를 묶어 다시 쓰게 해 줍니다.
// document·window 리스너를 onMounted에서 걸고 onBeforeUnmount에서 떼는 코드를 화면마다 쓰던 것을 줄였습니다.
import { onBeforeUnmount, onMounted } from 'vue'

/**
 * target이 돌려준 대상에 type 이벤트 리스너를 마운트할 때 걸고, 언마운트하기 전에 뗍니다. setup 안에서 부릅니다.
 * target을 함수로 받는 까닭: 서버 렌더링(SSR) 중에는 window·document가 없어서, 브라우저에서 마운트할 때 읽어야 합니다.
 */
export function useEventListener(
  target: () => EventTarget | null | undefined,
  type: string,
  listener: (event: Event) => void,
  options: AddEventListenerOptions = {},
): void {
  // abort() 한 번이면 이 컨트롤러의 signal로 건 리스너가 떨어집니다.
  const controller = new AbortController()
  // 마운트(브라우저에서 화면에 붙음)한 뒤에 겁니다. 대상이 없으면(?.) 아무것도 하지 않습니다.
  onMounted(() => target()?.addEventListener(type, listener, { ...options, signal: controller.signal }))
  // 화면에서 떨어지기 직전에 리스너를 뗍니다(떼지 않으면 사라진 컴포넌트의 함수가 계속 불림 = 메모리 누수).
  onBeforeUnmount(() => controller.abort())
}
