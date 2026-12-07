import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import type { ShallowRef } from 'vue'
import { isWebGLAvailable } from '../canvas'
import { whenNearViewport } from '../scheduling'

export function useLazyScene<Module, Scene extends { dispose: () => void }>(
  canvas: Readonly<ShallowRef<HTMLCanvasElement | null>>,
  load: () => Promise<Module>,
  build: (module: Module, canvas: HTMLCanvasElement) => Scene,
) {
  const supported = ref(true)
  const stale = ref(false)
  const drawable = computed(() => supported.value && !stale.value)
  const scene = shallowRef<Scene | null>(null)
  let unmounted = false
  let stopWatching = () => {}

  async function start(element: HTMLCanvasElement) {
    if (!isWebGLAvailable()) {
      supported.value = false
      return
    }
    let module: Module
    try {
      module = await load()
    } catch {
      stale.value = true
      return
    }
    if (unmounted) return
    scene.value = build(module, element)
  }

  onMounted(() => {
    const element = canvas.value
    if (!element) {
      supported.value = false
      return
    }
    stopWatching = whenNearViewport(element, () => void start(element))
  })

  onBeforeUnmount(() => {
    unmounted = true
    stopWatching()
    scene.value?.dispose()
    scene.value = null
  })

  return { scene, supported, stale, drawable }
}
