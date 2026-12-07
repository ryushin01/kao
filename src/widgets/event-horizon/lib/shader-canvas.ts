// [파일 설명] 화면 전체에 프래그먼트 셰이더 하나만 그리는 작은 WebGL 무대입니다.
// 소개 화면 첫 로딩에서 three.js(약 600KB)를 받지 않으려고 three.js 대신 WebGL을 직접 씁니다.
// WebGL 순서: 셰이더 컴파일 → 프로그램 연결 → 화면을 덮는 삼각형 버퍼 → 프레임마다 uniform을 넣고 drawArrays로 그리기
import { createFrameLoop, observeCanvas } from '@shared/lib'

// 정점 셰이더: 삼각형 세 꼭짓점의 위치를 그대로 넘기고, 픽셀마다 0~1 좌표(vUv)를 만들어 줍니다.
const VERTEX_SHADER = /* glsl */ `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`

// uniform 값: 숫자 하나(float) 또는 두 개(vec2)
type UniformValue = number | readonly [number, number]

/** createShaderCanvas에 넘기는 값 */
export interface ShaderCanvasOptions {
  canvas: HTMLCanvasElement
  fragmentShader: string
  /** 렌더 해상도 배율 상한. 브라우저 배율이 바뀔 때마다 기기 배율과 비교해 다시 적용합니다. */
  maxPixelRatio?: number
  /** 그리기 직전마다 부릅니다. delta는 초 단위입니다. uResolution은 무대가 넣습니다. */
  onFrame?: (delta: number) => void
  /** 브라우저가 거둬 간 컨텍스트를 되찾은 뒤 셰이더를 다시 만들지 못하면 부릅니다(화면은 대체 배경을 씁니다). */
  onFailure?: () => void
}

/** 돌려주는 무대 */
export interface ShaderCanvas {
  setUniform: (name: string, value: UniformValue) => void
  /** true면 매 프레임 그리고, false면 invalidate()를 부를 때만 그립니다. */
  setPlaying: (playing: boolean) => void
  invalidate: () => void
  dispose: () => void
}

/** 셰이더 소스를 GPU용으로 컴파일합니다. 실패하면 이유를 콘솔에 남기고 null */
function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
  console.warn('[event-horizon] 셰이더 컴파일 실패:', gl.getShaderInfoLog(shader))
  gl.deleteShader(shader)
  return null
}

/** 만든 GPU 자원(정리할 때 지움) */
interface Resources {
  program: WebGLProgram
  vertex: WebGLShader
  fragment: WebGLShader
  buffer: WebGLBuffer | null
}

/** 셰이더 프로그램과 화면을 덮는 삼각형 버퍼를 만듭니다. */
function build(gl: WebGLRenderingContext, fragmentShader: string): Resources | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentShader)
  const program = gl.createProgram()
  if (!vertex || !fragment || !program) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[event-horizon] 셰이더 연결 실패:', gl.getProgramInfoLog(program))
    return null
  }
  // useProgram: 이제부터 그리기에 이 프로그램을 씁니다.
  gl.useProgram(program)

  // 화면을 덮는 삼각형 하나(사각형 두 개보다 경계선 겹침이 없음). 화면 밖으로 튀어나온 부분은 GPU가 잘라 냅니다.
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  // aPosition 속성이 버퍼에서 점마다 두 숫자(x, y)씩 읽게 연결합니다.
  const position = gl.getAttribLocation(program, 'aPosition')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
  return { program, vertex, fragment, buffer }
}

/** WebGL을 쓸 수 없거나 셰이더를 만들지 못하면 null을 돌려줍니다(화면은 대체 배경을 씁니다). */
export function createShaderCanvas({ canvas, fragmentShader, maxPixelRatio = 1, onFrame, onFailure }: ShaderCanvasOptions): ShaderCanvas | null {
  // 배경은 투명·계단 현상 줄이기·깊이·스텐실이 필요 없어 모두 꺼 가볍게 만듭니다.
  const attributes: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }
  // WebGL2를 먼저, 안 되면 WebGL1. 두 컨텍스트 모두 여기서 쓰는 기능이 같아 WebGL1 타입으로 다룹니다.
  const gl = (canvas.getContext('webgl2', attributes) ?? canvas.getContext('webgl', attributes)) as WebGLRenderingContext | null
  if (!gl) return null

  let resources = build(gl, fragmentShader)
  if (!resources) return null

  // uniform 값과, 셰이더 안 위치(location)를 이름별로 기억합니다(위치 찾기는 비싸서 한 번만).
  const uniforms = new Map<string, UniformValue>()
  const locations = new Map<string, WebGLUniformLocation | null>()
  const locationOf = (name: string) => {
    if (!locations.has(name)) locations.set(name, resources ? gl.getUniformLocation(resources.program, name) : null)
    return locations.get(name) ?? null
  }

  // 컨텍스트를 잃었는지
  let lost = false
  let last = performance.now()

  // 한 프레임 그리기: 시간 계산 → 바깥 갱신(onFrame) → uniform 넣기 → 삼각형 그리기
  const render = () => {
    if (lost) return
    const now = performance.now()
    // 탭을 오래 숨겼다 돌아와도 한 번에 크게 흐르지 않게 0.1초로 자릅니다.
    const delta = Math.min((now - last) / 1000, 0.1)
    last = now
    onFrame?.(delta)
    for (const [name, value] of uniforms) {
      const location = locationOf(name)
      if (!location) continue
      if (typeof value === 'number') gl.uniform1f(location, value)
      else gl.uniform2f(location, value[0], value[1])
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  // 재생 중이고 화면 안에 있고 탭이 보일 때만 매 프레임 그립니다(@shared/lib canvas/frame-loop, 3D 무대와 같은 규칙).
  const frames = createFrameLoop({
    draw: render,
    onStart: () => {
      last = performance.now()
    },
    pageVisible: document.visibilityState !== 'hidden',
  })
  const invalidate = () => frames.invalidate()

  // 부모 크기 × 배율로 캔버스 해상도를 맞추고, 셰이더에 크기를 알려 줍니다.
  const resize = () => {
    const parent = canvas.parentElement
    if (!parent) return
    const ratio = Math.min(window.devicePixelRatio || 1, maxPixelRatio)
    const width = Math.max(1, Math.round(parent.clientWidth * ratio))
    const height = Math.max(1, Math.round(parent.clientHeight * ratio))
    // 크기가 같으면 다시 넣지 않습니다(캔버스 크기를 넣으면 내용이 지워짐).
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    uniforms.set('uResolution', [width, height])
    invalidate()
  }

  // 기기 배율·부모 크기·화면 안팎·탭 숨김을 지켜봅니다(@shared/lib observeCanvas).
  const stopObserving = observeCanvas({ canvas, frames, resize })

  // 브라우저가 컨텍스트를 거둬 가면 그리기를 멈춥니다(반복은 돌아도 그리지 않음). preventDefault()를 불러야 브라우저가 되돌려 줍니다.
  const onLost = (event: Event) => {
    event.preventDefault()
    lost = true
  }
  // 되찾은 컨텍스트에서는 이전 프로그램·버퍼·uniform 위치가 모두 무효라 다시 만듭니다.
  const onRestored = () => {
    resources = build(gl, fragmentShader)
    locations.clear()
    if (!resources) {
      onFailure?.()
      return
    }
    lost = false
    resize()
    frames.resume()
  }
  // 컨텍스트 이벤트 두 개를 한꺼번에 떼려고 컨트롤러 하나에 겁니다.
  const contextEvents = new AbortController()
  canvas.addEventListener('webglcontextlost', onLost, { signal: contextEvents.signal })
  canvas.addEventListener('webglcontextrestored', onRestored, { signal: contextEvents.signal })

  frames.resume()

  return {
    setUniform(name, value) {
      uniforms.set(name, value)
    },
    setPlaying: (next) => frames.setPlaying(next),
    invalidate,
    dispose() {
      frames.dispose()
      stopObserving()
      contextEvents.abort()
      // 잃은 컨텍스트의 자원은 이미 사라져 지울 것이 없습니다.
      if (!lost && resources) {
        gl.deleteBuffer(resources.buffer)
        gl.deleteProgram(resources.program)
        gl.deleteShader(resources.vertex)
        gl.deleteShader(resources.fragment)
      }
      // 컨텍스트를 바로 돌려줍니다(브라우저가 한 번에 열어 두는 WebGL 컨텍스트 수에는 한도가 있습니다).
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
