// [파일 설명] Rive 계기판을 언제·어떻게 미리 받을지 정합니다. Rive 런타임은 이 파일에서 동적 import로만 가져와 첫 화면에 넣지 않습니다.
import { FIRST_USE_FALLBACK_MS, whenIdleAfterFirstUse } from '@shared/lib'
import type { DrivingUiPlayer, DrivingUiPlayerOptions } from './rive-player'

/** 첫 화면을 다 받은 뒤 사용자가 아무것도 하지 않아도 이만큼 지나면 받습니다. */
export const PRELOAD_FALLBACK_MS = FIRST_USE_FALLBACK_MS

/**
 * 데이터 절약 모드면 큰 로딩 화면 파일(4MB)과 런타임을 받지 않습니다.
 * navigator.connection은 일부 브라우저에만 있어 타입이 없으므로 unknown으로 받아 차례로 좁혀 읽습니다.
 */
export function prefersSavingData(nav: object = navigator): boolean {
  const connection: unknown = 'connection' in nav ? nav.connection : undefined
  return typeof connection === 'object' && connection !== null && 'saveData' in connection && connection.saveData === true
}

/**
 * 첫 화면을 다 받은 뒤 화면을 쓰기 시작하거나 fallback 시간이 지나면 한가할 때 task를 한 번 부릅니다(whenIdleAfterFirstUse).
 * 데이터 절약 모드면 부르지 않습니다. 돌려준 함수를 부르면 아직 부르지 않은 task를 취소합니다.
 */
export function whenIdleAfterLoad(task: () => void, fallback = PRELOAD_FALLBACK_MS): () => void {
  if (prefersSavingData()) return () => {}
  return whenIdleAfterFirstUse(task, fallback)
}

/** 미리 읽어 둔 Rive 계기판. 캔버스를 주면 그 위에 플레이어를 만듭니다. */
export interface DrivingUiAssets {
  createPlayer(canvas: HTMLCanvasElement, options: DrivingUiPlayerOptions): DrivingUiPlayer
}

// 받는 중(Promise)과 받은 결과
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
