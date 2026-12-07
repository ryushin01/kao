// [파일 설명] 실제 3D 모델 파일(GLB)의 주소와 치수입니다. GLB는 3D 모델·재질·텍스처를 한 파일에 담는 glTF의 이진 형식입니다.
import type { VehicleModelId } from '@shared/api'

/** 모델 파일 하나의 정보 */
export interface ModelAsset {
  /** 턴테이블(탈것 상세)에 쓰는 자세한 버전 */
  url: string
  /** 관제 지도용 가벼운 버전. 모든 모델이 관제 지도에서 달리므로 모델마다 있습니다. */
  liteUrl: string
  /** 실제 전장(m). 모델을 이 길이에 맞춰 키웁니다. */
  length: number
  /** wheel_N 노드의 반지름(m). 달린 거리로 바퀴 회전각을 계산합니다. */
  wheelRadii: number[]
  /** 굽은 길에서 차체를 기울이는지(이륜차) */
  leans: boolean
}

/**
 * Sketchfab 원본을 scripts/build-models.mjs로 바꾼 실제 3D 모델. 없는 모델(STRiDA)은 직접 만든 모형을 씁니다.
 * 원작자와 라이선스(CC BY 4.0, Alphard는 Sketchfab Standard)는 README의 '출처'에 있습니다.
 * Partial<…>: 모든 모델이 있지는 않다는 뜻(없으면 undefined)
 */
export const MODEL_ASSETS: Partial<Record<VehicleModelId, ModelAsset>> = {
  'genesis-g80': {
    url: '/models/genesis-g80.glb',
    liteUrl: '/models/genesis-g80.lite.glb',
    length: 4.995,
    wheelRadii: [0.36, 0.36, 0.36, 0.36],
    leans: false,
  },
  'lamborghini-aventador': {
    url: '/models/lamborghini-aventador.glb',
    liteUrl: '/models/lamborghini-aventador.lite.glb',
    length: 4.868,
    wheelRadii: [0.33, 0.33, 0.355, 0.355],
    leans: false,
  },
  'ducati-panigale-v4s': {
    url: '/models/ducati-panigale-v4s.glb',
    liteUrl: '/models/ducati-panigale-v4s.lite.glb',
    length: 2.11,
    wheelRadii: [0.3, 0.33],
    leans: true,
  },
  'genesis-essentia': {
    url: '/models/genesis-essentia.glb',
    liteUrl: '/models/genesis-essentia.lite.glb',
    length: 4.6,
    wheelRadii: [0.39, 0.39, 0.39, 0.39],
    leans: false,
  },
  'renault-arkana': {
    url: '/models/renault-arkana.glb',
    liteUrl: '/models/renault-arkana.lite.glb',
    length: 4.545,
    wheelRadii: [0.345, 0.345, 0.345, 0.345],
    leans: false,
  },
  'toyota-alphard': {
    url: '/models/toyota-alphard.glb',
    liteUrl: '/models/toyota-alphard.lite.glb',
    length: 4.995,
    wheelRadii: [0.365, 0.365, 0.365, 0.365],
    leans: false,
  },
}
