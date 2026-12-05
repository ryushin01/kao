import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest'

/** 모듈이 결과를 기억하므로 경우마다 새로 불러옵니다. */
async function load() {
  vi.resetModules()
  return import('./webgl')
}

describe('isWebGLAvailable', () => {
  afterEach(() => vi.restoreAllMocks())

  it('확인에 쓴 WebGL 컨텍스트는 바로 놓아 주고, 한 번만 확인한다', async () => {
    const loseContext = vi.fn()
    // TensorFlow.js가 WebGPU 타입(getContext('webgpu') 겹쳐 쓰기)을 함께 싣기 때문에 모의 함수의 모양을 직접 적습니다.
    const getContext = (vi.spyOn(HTMLCanvasElement.prototype, 'getContext') as unknown as MockInstance<(id: string) => unknown>).mockReturnValue({
      getExtension: () => ({ loseContext }),
    })
    const { isWebGLAvailable } = await load()

    expect(isWebGLAvailable()).toBe(true)
    expect(isWebGLAvailable()).toBe(true)
    expect(loseContext).toHaveBeenCalledTimes(1)
    expect(getContext).toHaveBeenCalledTimes(1)
  })

  it('WebGL을 쓸 수 없으면 false', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const { isWebGLAvailable } = await load()

    expect(isWebGLAvailable()).toBe(false)
  })
})
