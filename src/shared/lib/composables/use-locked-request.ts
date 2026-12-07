import { ref } from 'vue'

export interface LockedRequestOptions<Input, Result> {
  send: (input: Input) => Promise<Result>
  onSuccess?: (result: Result) => void | Promise<void>
  fallbackError: string
}

export function useLockedRequest<Input, Result>({ send, onSuccess, fallbackError }: LockedRequestOptions<Input, Result>) {
  const isPending = ref(false)
  const error = ref<string | null>(null)
  let locked = false

  async function mutate(input: Input) {
    if (locked) return
    locked = true
    isPending.value = true
    error.value = null
    try {
      const result = await send(input)
      await onSuccess?.(result)
    } catch (cause) {
      locked = false
      error.value = cause instanceof Error ? cause.message : fallbackError
    } finally {
      isPending.value = false
    }
  }

  return { mutate, isPending, error }
}
