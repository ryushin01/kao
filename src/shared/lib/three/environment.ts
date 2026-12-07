// [파일 설명] three.js 장면에 스튜디오 조명 환경을 씌웁니다.
// 금속 도장과 유리는 주변이 비쳐야 진짜처럼 보이는데, 실제 주변 사진(HDR) 대신 three.js가 제공하는 RoomEnvironment(방 모양 조명)를 씁니다.
import { PMREMGenerator } from 'three'
import type { Scene, WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * renderer로 반사 지도를 만들어 scene.environment에 넣고, 정리 함수를 돌려줍니다.
 * 반사 지도 한 면은 256입니다(three.js 0.187의 PMREMGenerator는 256보다 작게 만들지 않습니다).
 */
export function applyStudioEnvironment(renderer: WebGLRenderer, scene: Scene, intensity = 0.55) {
  // PMREM: 거칠기마다 흐린 정도가 다른 반사 지도를 미리 계산해 두는 도구(Prefiltered Mipmapped Radiance Environment Map)
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  // 방 장면을 반사 지도로 굽습니다. 0.04는 흐림 정도, 0.1·100은 가까운·먼 면 거리
  const target = pmrem.fromScene(room, 0.04, 0.1, 100)
  // 장면 전체의 물체가 이 지도를 반사·조명으로 씁니다.
  scene.environment = target.texture
  scene.environmentIntensity = intensity
  // 구운 뒤에는 원본 방 장면과 생성기가 필요 없어 바로 GPU 자원을 돌려줍니다.
  room.dispose()
  pmrem.dispose()
  // 장면을 닫을 때 반사 지도도 돌려줍니다.
  return () => target.dispose()
}
