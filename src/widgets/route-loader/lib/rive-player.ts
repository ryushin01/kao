import { Alignment, Fit, Layout, Rive, RiveFile, RuntimeLoader } from '@rive-app/canvas'
import riveWasmUrl from '@rive-app/canvas/rive.wasm?url'
import { DRIVING_UI_ACCELERATOR, DRIVING_UI_ARTBOARD, DRIVING_UI_SRC, DRIVING_UI_STATE_MACHINE, KAO_PRIMARY, KAO_SECONDARY, drivingUiFrame } from './driving-ui'
import type { DrivingUiFrame } from './driving-ui'

// 이 조각은 첫 화면 뒤에 따로 받습니다(preload.ts). Rive 런타임(WASM)도 CDN이 아니라 이 사이트의 빌드 파일에서 받아
// 오프라인에서도 뜨게 합니다(서비스 워커가 /_nuxt/ 조각을 저장).
RuntimeLoader.setWasmUrl(riveWasmUrl)
RuntimeLoader.setWasmFallbackUrl(null)
// 상태 머신 입력 dashboardReady는 이 파일에 데이터 바인딩 대신 남아 있어 그대로 씁니다. isAccelerating은 파일 안의
// 가속 애니메이션이 속도를 직접 움직이므로 켜지 않고, 속도는 로딩 진행률로만 정합니다.
Rive.suppressDeprecationWarnings = ['state-machine-inputs']

export interface DrivingUiPlayer {
  /** 진행률(0~1)을 계기판에 넣습니다. */
  setProgress(progress: number): void
  /** 속도를 끝까지 올리고 페달을 떼는 마무리 동작을 냅니다. */
  finish(): void
  destroy(): void
}

export interface DrivingUiPlayerOptions {
  /** 동작 줄이기: 첫 장면을 그린 뒤 멈추고, 그 뒤로는 다시 그리지 않습니다. */
  still: boolean
  onReady?: () => void
}

/** .riv 파일을 받아 한 번만 읽어 둡니다(화면을 옮길 때마다 다시 읽지 않게). */
export async function loadDrivingUiFile(): Promise<RiveFile> {
  const response = await fetch(DRIVING_UI_SRC)
  if (!response.ok) throw new Error(`로딩 화면 파일을 받지 못했습니다(${response.status}).`)
  const file = new RiveFile({ buffer: await response.arrayBuffer(), enableRiveAssetCDN: false })
  await file.init()
  // 만든 쪽(이 모듈)의 참조를 하나 잡아 둡니다. RiveFile은 만든 쪽 몫의 참조가 없어, 화면을 한 번 옮기고 계기판을 정리하면
  // (Rive.cleanup) 마지막 참조가 풀려 파일이 지워지고, 다음 이동부터 'Problem loading file'로 진행 막대만 떴습니다.
  file.getInstance()
  return file
}

export function createDrivingUiPlayer(canvas: HTMLCanvasElement, file: RiveFile, options: DrivingUiPlayerOptions): DrivingUiPlayer {
  let destroyed = false
  let ready = false
  let pending: DrivingUiFrame = drivingUiFrame(0)
  let finishing = false

  const rive = new Rive({
    canvas,
    riveFile: file,
    artboard: DRIVING_UI_ARTBOARD,
    stateMachine: DRIVING_UI_STATE_MACHINE,
    autoplay: true,
    autoBind: true,
    // 보기만 하는 장식입니다. 누르기·초점·시맨틱 오버레이를 만들지 않습니다.
    shouldDisableRiveListeners: true,
    layout: new Layout({ fit: Fit.Cover, alignment: Alignment.Center }),
    onLoad: () => {
      if (destroyed) return
      ready = true
      rive.resizeDrawingSurfaceToCanvas()
      const vm = rive.viewModelInstance
      vm?.color('primaryColor')?.rgb(KAO_PRIMARY.r, KAO_PRIMARY.g, KAO_PRIMARY.b)
      vm?.color('secondaryColor')?.rgb(KAO_SECONDARY.r, KAO_SECONDARY.g, KAO_SECONDARY.b)
      // 시동(LAUNCH) 화면을 건너뛰고 계기판부터 보입니다.
      setInput('dashboardReady', true)
      apply(pending)
      if (finishing) fireConfirmed()
      if (options.still) {
        // 바인딩한 값이 반영되도록 두 프레임을 그린 뒤 멈춥니다.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!destroyed) rive.pause()
            options.onReady?.()
          }),
        )
      } else {
        options.onReady?.()
      }
    },
  })

  function setInput(name: string, value: boolean) {
    for (const input of rive.stateMachineInputs(DRIVING_UI_STATE_MACHINE) ?? []) {
      if (input.name === name) input.value = value
    }
  }

  function fireConfirmed() {
    rive.viewModelInstance?.viewModel(DRIVING_UI_ACCELERATOR)?.trigger('confirmed')?.trigger()
  }

  function apply(frame: DrivingUiFrame) {
    const vm = rive.viewModelInstance
    if (!vm) return
    for (const key of ['speedControl', 'speedValue', 'arcValue', 'navArrowControl'] as const) {
      const property = vm.number(key)
      if (property) property.value = frame[key]
    }
    const gear = vm.string('gear')
    if (gear) gear.value = frame.gear
    const mode = vm.enum('drivingMode')
    if (mode) mode.value = frame.drivingMode
    const weather = vm.boolean('weatherTrigger')
    if (weather) weather.value = frame.weatherTrigger
    const press = vm.viewModel(DRIVING_UI_ACCELERATOR)?.boolean('pressBoolean')
    if (press) press.value = frame.pressBoolean
  }

  return {
    setProgress(progress) {
      if (options.still || finishing) return
      pending = drivingUiFrame(progress)
      if (ready) apply(pending)
    },
    finish() {
      if (options.still || finishing) return
      finishing = true
      pending = drivingUiFrame(1, true)
      if (!ready) return
      apply(pending)
      fireConfirmed()
    },
    destroy() {
      destroyed = true
      rive.cleanup()
    },
  }
}
