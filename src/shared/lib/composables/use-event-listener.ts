import { onBeforeUnmount, onMounted } from 'vue'

export function useEventListener(
  target: () => EventTarget | null | undefined,
  type: string,
  listener: (event: Event) => void,
  options: AddEventListenerOptions = {},
): void {
  const controller = new AbortController()
  onMounted(() => target()?.addEventListener(type, listener, { ...options, signal: controller.signal }))
  onBeforeUnmount(() => controller.abort())
}
