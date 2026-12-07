// [파일 설명] requestAnimationFrame(rAF) 그리기 반복입니다. 3D 무대와 블랙홀 배경이 함께 씁니다.
// rAF는 브라우저가 다음 화면을 그리기 직전에 콜백을 한 번 불러 주는 API로, 보통 초당 60번(모니터 주사율)입니다.
// 규칙
// - 재생 중이고(playing) 화면 안에 있고(inView) 탭이 보일 때(pageVisible)만 매 프레임 그립니다.
// - 그 밖에는 invalidate()로 요청할 때만 한 번 그립니다(동작 줄이기, 카메라를 끌 때 등).
// - 보이지 않는 동안의 요청은 그리지 않고 기억했다가(missed), 다시 보이면 한 번 그립니다.
// 그리는 중에 카메라 컨트롤이 change를 내며 다시 요청하는 연쇄(자동 회전·따라가기)도 화면 밖에서는 여기서 멈춥니다.
// - 같은 프레임을 두 번 그리지 않습니다. 반복 중에 들어온 요청은 다음 반복 프레임이 그리고,
// 반복이 아닐 때 그리는 동안 들어온 요청(감속 중인 컨트롤 등)은 다음 프레임에 한 번 더 그립니다.
/** createFrameLoop에 넘기는 값 */
export interface FrameLoopOptions {
  /** 한 프레임 그리기 */
  draw: () => void
  /** 반복을 (다시) 시작할 때 부릅니다(경과 시간 시계를 맞추는 데 씀). */
  onStart?: () => void
  /** 처음 상태들. 기본값은 모두 true입니다. */
  playing?: boolean
  inView?: boolean
  pageVisible?: boolean
  /** 다음 프레임 예약과 취소. 기본은 rAF이고, 테스트에서는 가짜 함수로 바꿔 프레임을 손으로 넘깁니다. */
  schedule?: (callback: () => void) => number
  cancel?: (id: number) => void
}

/** createFrameLoop가 돌려주는 조작 손잡이 */
export interface FrameLoop {
  setPlaying: (playing: boolean) => void
  setInView: (inView: boolean) => void
  setPageVisible: (visible: boolean) => void
  /** 한 번 그리기를 요청합니다(반복 중이면 반복이 그림). */
  invalidate: () => void
  /** 지금 상태에 맞게 다시 그립니다: 반복할 수 있으면 반복을 시작하고, 아니면 한 번 그립니다. */
  resume: () => void
  /** 매 프레임 반복 중인지. readonly 게터라 바깥에서 바꿀 수 없습니다. */
  readonly running: boolean
  dispose: () => void
}

/** 그리기 반복을 만듭니다. 상태는 모두 이 함수 안의 지역 변수(클로저)에 두어, 돌려준 메서드로만 바꿀 수 있습니다. */
export function createFrameLoop({
  draw,
  onStart,
  playing = true,
  inView = true,
  pageVisible = true,
  schedule = (callback) => requestAnimationFrame(callback),
  cancel = (id) => cancelAnimationFrame(id),
}: FrameLoopOptions): FrameLoop {
  // 반복 프레임 예약 번호(0이면 예약 없음)
  let loopId = 0
  // invalidate로 예약한 한 번 그리기의 번호(0이면 없음)
  let pendingId = 0
  // 지금 draw()를 실행하는 중인지
  let drawing = false
  // 보이지 않는 동안 받은 그리기 요청이 있었는지
  let missed = false
  // dispose 뒤에는 아무것도 예약하지 않습니다.
  let disposed = false

  // 보이는지: 화면 안이고 탭도 보일 때
  const visible = () => inView && pageVisible
  // 매 프레임 돌려도 되는지: 재생 중이면서 보일 때
  const active = () => playing && visible()

  // 그리는 동안 drawing을 켜 둡니다. try/finally라 draw가 예외를 던져도 반드시 꺼집니다.
  const drawOnce = () => {
    drawing = true
    try {
      draw()
    } finally {
      drawing = false
    }
  }

  // 반복의 한 프레임: 그리고, 여전히 돌려도 되면 다음 프레임을 예약합니다.
  const frame = () => {
    loopId = 0
    drawOnce()
    // 그리는 중에 반복을 다시 시작했으면(start) 이미 다음 프레임이 예약돼 있어 하나 더 예약하지 않습니다(반복이 둘이 되지 않게).
    if (!disposed && loopId === 0 && active()) loopId = schedule(frame)
  }

  // 반복 시작: 이미 돌고 있거나 돌릴 조건이 아니면 그만둡니다.
  const start = () => {
    if (disposed || loopId !== 0 || !active()) return
    // 따로 예약해 둔 한 번 그리기는 반복이 대신 그리므로 취소합니다.
    if (pendingId !== 0) {
      cancel(pendingId)
      pendingId = 0
    }
    missed = false
    // 경과 시간 시계를 지금으로 맞춥니다(멈췄던 동안의 시간이 한 번에 흐르지 않게).
    onStart?.()
    loopId = schedule(frame)
  }

  // 한 번 그리기 요청
  const invalidate = () => {
    if (disposed) return
    // 보이지 않으면 그리지 않고 '놓친 요청'으로 기억만 합니다.
    if (!visible()) {
      missed = true
      return
    }
    // 이미 다음 프레임이 예약돼 있거나, 반복 중에 그리는 동안의 요청이면 다음 반복 프레임이 그립니다.
    if (loopId !== 0 || pendingId !== 0 || (drawing && active())) return
    pendingId = schedule(() => {
      pendingId = 0
      // 예약한 사이 화면을 벗어났을 수 있어 한 번 더 확인합니다.
      if (!visible()) {
        missed = true
        return
      }
      drawOnce()
    })
  }

  // 지금 조건에 맞게: 돌릴 수 있으면 반복, 보이기만 하면 한 번 그리기
  const resume = () => {
    if (active()) start()
    else if (visible()) {
      missed = false
      invalidate()
    }
  }

  /** 보이게 되면 반복을 시작하거나, 보이지 않는 동안 받은 요청을 한 번 그립니다. */
  const refresh = () => {
    if (active()) start()
    else if (visible() && missed) {
      missed = false
      invalidate()
    }
  }

  return {
    setPlaying(next) {
      playing = next
      // 멈추면 멈춘 모습을 한 번 그립니다.
      if (active()) start()
      else invalidate()
    },
    setInView(next) {
      inView = next
      refresh()
    },
    setPageVisible(next) {
      pageVisible = next
      refresh()
    },
    invalidate,
    resume,
    // get running(): 속성처럼 읽지만 읽을 때마다 함수가 계산하는 게터입니다.
    get running() {
      return loopId !== 0
    },
    // 정리: 예약한 프레임을 모두 취소하고 다시 예약하지 못하게 합니다.
    dispose() {
      disposed = true
      if (loopId !== 0) cancel(loopId)
      if (pendingId !== 0) cancel(pendingId)
      loopId = 0
      pendingId = 0
    },
  }
}
