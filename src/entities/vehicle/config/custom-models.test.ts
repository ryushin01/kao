import { describe, expect, it } from 'vitest'
import { resolveCustomModels } from './custom-models'

// import.meta.glob이 돌려주는 키 모양(이 파일에서 본 상대 경로)을 그대로 흉내 냅니다.
const dir = '../../../../custom-models/'

describe('교체용 3D 모델 폴더(custom-models)', () => {
  it('모델 id 이름의 .glb·.gltf 파일을 그 모델의 교체 모델로 씁니다', () => {
    const models = resolveCustomModels({ [`${dir}genesis-g80.glb`]: '/_nuxt/genesis-g80.abc.glb', [`${dir}strida-lt.gltf`]: '/_nuxt/strida-lt.def.gltf' }, {})
    expect(models['genesis-g80']?.url).toBe('/_nuxt/genesis-g80.abc.glb')
    expect(models['strida-lt']?.url).toBe('/_nuxt/strida-lt.def.gltf')
    expect(models['genesis-g80']?.rotateY).toBe(0)
  })

  it('모델 id 이름의 폴더에 넣은 .gltf는 같은 폴더의 .bin·텍스처를 폴더 안 경로로 찾습니다', () => {
    const models = resolveCustomModels(
      {
        [`${dir}renault-arkana/scene.gltf`]: '/_nuxt/scene.1.gltf',
        [`${dir}renault-arkana/scene.bin`]: '/_nuxt/scene.2.bin',
        [`${dir}renault-arkana/textures/paint.png`]: '/_nuxt/paint.3.png',
      },
      {},
    )
    expect(models['renault-arkana']?.url).toBe('/_nuxt/scene.1.gltf')
    expect(models['renault-arkana']?.resources).toEqual({ 'scene.bin': '/_nuxt/scene.2.bin', 'textures/paint.png': '/_nuxt/paint.3.png' })
  })

  it('모델 id가 아닌 이름과 주소가 아닌 값은 무시합니다', () => {
    const models = resolveCustomModels({ [`${dir}my-car.glb`]: '/_nuxt/my-car.glb', [`${dir}toyota-alphard.glb`]: 42 }, {})
    expect(models).toEqual({})
  })

  it('폴더 바로 아래 파일이 같은 id의 하위 폴더보다 먼저입니다', () => {
    const models = resolveCustomModels({ [`${dir}genesis-g80/scene.gltf`]: '/_nuxt/a.gltf', [`${dir}genesis-g80.glb`]: '/_nuxt/b.glb' }, {})
    expect(models['genesis-g80']?.url).toBe('/_nuxt/b.glb')
  })

  it('<id>.json의 rotateY·length·leans를 읽고, 잘못된 값은 버립니다', () => {
    const files = { [`${dir}genesis-g80.glb`]: '/_nuxt/g80.glb', [`${dir}strida-lt.glb`]: '/_nuxt/strida.glb' }
    const models = resolveCustomModels(files, {
      [`${dir}genesis-g80.json`]: { rotateY: 180, length: 5.1, leans: false },
      [`${dir}strida-lt.json`]: { rotateY: '뒤로', length: -1, leans: 'yes' },
    })
    expect(models['genesis-g80']).toMatchObject({ rotateY: 180, length: 5.1, leans: false })
    expect(models['strida-lt']).toEqual({ url: '/_nuxt/strida.glb', resources: {}, rotateY: 0 })
  })
})
