// [파일 설명] canvas 묶음의 공개 API. 캔버스 그리기에 쓰는 도구(three.js 없이 쓸 수 있는 것)를 모았습니다.
// 바깥에서는 '@shared/lib'이 다시 내보낸 이름으로 가져옵니다.
export { observeCanvas } from './canvas-observer'
// 캔버스 크기·배율·화면 안팎·탭 숨김 감시
export { createFrameLoop } from './frame-loop'
// 재생·화면 안·탭 보임일 때만 매 프레임 그리는 requestAnimationFrame 반복
export type { FrameLoop, FrameLoopOptions } from './frame-loop'
export { isWebGLAvailable } from './webgl'
// WebGL을 쓸 수 있는지(한 번만 확인하고 기억)
