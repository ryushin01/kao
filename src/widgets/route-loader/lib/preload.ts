import type { DrivingUiPlayer, DrivingUiPlayerOptions } from './rive-player'

/** 첫 화면을 다 받은 뒤 사용자가 아무것도 하지 않아도 이만큼 지나면 받습니다. */
export const PRELOAD_FALLBACK_MS = 15_000
const IDLE_TIMEOUT_MS = 5000
/** 사용자가 화면을 쓰기 시작했다는 신호. 이때부터 다른 화면으로 옮길 수 있습니다. */
const INTERACTION_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'wheel'] as const

/** 데이터 절약 모드면 큰 로딩 화면 파일(4MB)과 런타임을 받지 않습니다. */
export function prefersSavingData(nav: object = navigator): boolean {
  const connection: unknown = 'connection' in nav ? nav.connection : undefined
  return typeof connection === 'object' && connection !== null && 'saveData' in connection && connection.saveData === true
}

/**
 * 첫 화면을 다 받은(load) 뒤, 사용자가 화면을 쓰기 시작하거나(포인터·키·터치·휠) fallback 시간이 지나면 한가할 때
 * (requestIdleCallback) task를 한 번 부릅니다. 첫 화면 그리기·측정(Lighthouse)과 겹치지 않게 합니다.
 * 데이터 절약 모드면 부르지 않습니다. 돌려준 함수를 부르면 아직 부르지 않은 task를 취소합니다.
 */
export function whenIdleAfterLoad(task: () => void, fallback = PRELOAD_FALLBACK_MS): () => void {
  if (prefersSavingData()) return () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let idle: number | undefined
  let started = false
  const stopListening = () => {
    clearTimeout(timer)
    for (const type of INTERACTION_EVENTS) window.removeEventListener(type, run)
  }
  function run() {
    if (started) return
    started = true
    stopListening()
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS })
    else task()
  }
  const schedule = () => {
    timer = setTimeout(run, fallback)
    for (const type of INTERACTION_EVENTS) window.addEventListener(type, run, { once: true, passive: true })
  }
  if (document.readyState === 'complete') schedule()
  else window.addEventListener('load', schedule, { once: true })
  return () => {
    stopListening()
    window.removeEventListener('load', schedule)
    if (idle !== undefined) window.cancelIdleCallback(idle)
  }
}

/** 미리 읽어 둔 Rive 계기판. 캔버스를 주면 그 위에 플레이어를 만듭니다. */
export interface DrivingUiAssets {
  createPlayer(canvas: HTMLCanvasElement, options: DrivingUiPlayerOptions): DrivingUiPlayer
}

let loading: Promise<DrivingUiAssets> | undefined
let loaded: DrivingUiAssets | undefined

/** Rive 런타임 조각과 .riv 파일을 받아 읽어 둡니다. 여러 번 불러도 한 번만 받고, 실패하면 다음에 다시 받습니다. */
export function preloadDrivingUi(): Promise<DrivingUiAssets> {
  loading ??= import('./rive-player')
    .then(async (module) => {
      const file = await module.loadDrivingUiFile()
      const assets: DrivingUiAssets = { createPlayer: (canvas, options) => module.createDrivingUiPlayer(canvas, file, options) }
      loaded = assets
      return assets
    })
    .catch((error: unknown) => {
      loading = undefined
      throw error
    })
  return loading
}

/** 다 받아 바로 쓸 수 있으면 그것을, 아니면 null입니다(그동안은 CSS 로딩 표시로 대신함). */
export function readyDrivingUi(): DrivingUiAssets | null {
  return loaded ?? null
}
