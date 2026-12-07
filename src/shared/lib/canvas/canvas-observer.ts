import type { FrameLoop } from './frame-loop'

export interface CanvasObserverOptions {
  canvas: HTMLCanvasElement
  frames: Pick<FrameLoop, 'setInView' | 'setPageVisible'>
  resize: () => void
}

export function observeCanvas({ canvas, frames, resize }: CanvasObserverOptions): () => void {
  const listeners = new AbortController()
  let ratioQuery: AbortController | null = null

  const watchPixelRatio = () => {
    ratioQuery?.abort()
    ratioQuery = new AbortController()
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
    query.addEventListener(
      'change',
      () => {
        resize()
        watchPixelRatio()
      },
      { signal: ratioQuery.signal },
    )
  }
  watchPixelRatio()

  const resizeObserver = new ResizeObserver(resize)
  if (canvas.parentElement) resizeObserver.observe(canvas.parentElement)
  resize()

  const intersection = new IntersectionObserver(([entry]) => frames.setInView(entry?.isIntersecting ?? true))
  intersection.observe(canvas)

  document.addEventListener('visibilitychange', () => frames.setPageVisible(document.visibilityState !== 'hidden'), { signal: listeners.signal })

  return () => {
    listeners.abort()
    ratioQuery?.abort()
    resizeObserver.disconnect()
    intersection.disconnect()
  }
}
