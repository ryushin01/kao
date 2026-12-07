// [파일 설명] 미니어처(3D 탈것 모형) 묶음의 진입점. 모델 id로 직접 만든 모형을 고르고, 실제 3D 모델(GLB) 불러오기를 내보냅니다.
import type { VehicleModelId } from '@shared/api'
import { createDucatiPanigaleV4S } from './ducati-panigale-v4s'
import { createGenesisG80 } from './genesis-g80'
import { createLamborghiniAventador } from './lamborghini-aventador'
import { createGenesisEssentia, createRenaultArkana, createToyotaAlphard } from './new-models'
import { createStridaLT } from './strida-lt'
import type { Miniature } from './parts'

// 모델 id → 모형을 만드는 함수 표. Record라 모델을 더하면 여기서 빠뜨릴 수 없습니다.
const builders: Record<VehicleModelId, (paintHex: string) => Miniature> = {
  'genesis-g80': createGenesisG80,
  'lamborghini-aventador': createLamborghiniAventador,
  'ducati-panigale-v4s': createDucatiPanigaleV4S,
  'strida-lt': createStridaLT,
  'genesis-essentia': createGenesisEssentia,
  'renault-arkana': createRenaultArkana,
  'toyota-alphard': createToyotaAlphard,
}

/** 직접 만든 모형을 도장 색으로 만듭니다(실제 모델을 받기 전·받지 못했을 때 보임). */
export function createMiniature(modelId: VehicleModelId, paintHex: string): Miniature {
  return builders[modelId](paintHex)
}

/** 굴러간 거리(m)만큼 바퀴를 돌립니다. 회전각(라디안) = 거리 ÷ 반지름. +x가 앞이라 z축 기준 음의 방향으로 돕니다. */
export function rollWheels(miniature: Miniature, distance: number) {
  for (const wheel of miniature.wheels) wheel.object.rotation.z -= distance / wheel.radius
}

// 실제 3D 모델(GLB) 불러오기
export { loadModelMiniature, preloadModel } from './gltf-model'

export type { Miniature }
