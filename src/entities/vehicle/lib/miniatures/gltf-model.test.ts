import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { fitToVehicle } from './gltf-model'

// 가운데에서 벗어난 상자 하나짜리 장면(가로 x 1, 높이 y 0.5, 길이 z 4)을 만듭니다.
function offCenterScene() {
  const scene = new Group()
  const mesh = new Mesh(new BoxGeometry(1, 0.5, 4), new MeshStandardMaterial())
  mesh.position.set(3, 2, -1)
  scene.add(mesh)
  return scene
}

function boundsOf(object: Group) {
  object.updateMatrixWorld(true)
  return new Box3().setFromObject(object)
}

describe('교체 모델 크기·방향 맞춤', () => {
  it('긴 축이 z(glTF 기본 앞)면 +x 앞으로 돌리고, 전장에 맞춰 키우고, 바닥 y=0·가운데 정렬합니다', () => {
    const box = boundsOf(fitToVehicle(offCenterScene(), 5, 0))
    const size = box.getSize(new Vector3())
    expect(size.x).toBeCloseTo(5)
    expect(size.z).toBeCloseTo(1.25)
    expect(box.min.y).toBeCloseTo(0)
    expect(box.getCenter(new Vector3()).x).toBeCloseTo(0)
    expect(box.getCenter(new Vector3()).z).toBeCloseTo(0)
  })

  it('rotateY 90이면 자동 맞춤 뒤 90도 더 돌아 긴 축이 z로 갑니다(전장은 그대로 맞춤)', () => {
    const size = boundsOf(fitToVehicle(offCenterScene(), 5, 90)).getSize(new Vector3())
    expect(size.z).toBeCloseTo(5)
    expect(size.x).toBeCloseTo(1.25)
  })
})
