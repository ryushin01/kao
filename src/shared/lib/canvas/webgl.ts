// [파일 설명] 이 브라우저가 WebGL(웹에서 GPU로 3D를 그리는 API)을 쓸 수 있는지 확인합니다.
// 결과를 기억하는 변수. undefined면 아직 확인하지 않은 것입니다.
let webglAvailable: boolean | undefined

/**
 * WebGL을 쓸 수 있는지. 위젯이 뜰 때마다 부르므로 한 번만 확인하고 결과를 기억합니다.
 * 확인에 쓴 컨텍스트는 바로 놓아 줍니다. 브라우저가 한 번에 열어 두는 WebGL 컨텍스트 수에는 한도(보통 16개)가 있습니다.
 */
export function isWebGLAvailable(): boolean {
  if (webglAvailable !== undefined) return webglAvailable
  try {
    // 확인용 캔버스(화면에 붙이지 않음)
    const canvas = document.createElement('canvas')
    // WebGL2를 먼저, 안 되면 WebGL1을 시도합니다. 둘 다 안 되면 null입니다.
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    // WEBGL_lose_context 확장으로 컨텍스트를 바로 돌려줍니다(캔버스가 가비지 컬렉션될 때까지 기다리지 않게).
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    webglAvailable = gl !== null
  } catch {
    // 드물게 getContext가 예외를 던지는 환경(일부 가상 머신 등)도 '못 씀'으로 봅니다.
    webglAvailable = false
  }
  return webglAvailable
}
