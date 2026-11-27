import type { DataTexture } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SeoulMapData } from './map-geometry'
import { edgeFade, loadSeoulMap, ribbon, SEOUL_MAP_URL } from './seoul-map'

describe('ribbon', () => {
  it('띠 배열로 three.js 도형을 만듭니다', () => {
    const geometry = ribbon([[0, 0, 100, 0]], 20, 10)
    expect(geometry.getIndex()!.count).toBe(6)
    expect(geometry.getAttribute('position').count).toBe(4)
    expect(geometry.boundingSphere).not.toBeNull()
  })
})

describe('edgeFade', () => {
  it('지도 안쪽은 투명하고, 끝으로 갈수록 바닥색이 진해져 범위 밖은 불투명합니다', () => {
    const { mesh, dispose } = edgeFade({ minX: 0, maxX: 10_000, minZ: 0, maxZ: 10_000 }, 1000, 100, '#060404')
    const texture = mesh.material.alphaMap as DataTexture
    const { data, width } = texture.image as { data: Uint8Array; width: number }
    const alpha = (column: number, row: number) => data[(row * width + column) * 4 + 1]!
    const middle = width / 2
    expect(alpha(middle, middle)).toBe(0)
    // 판은 범위보다 fade/2만큼 넓어, 가장자리 칸은 범위 밖(불투명)입니다.
    expect(alpha(0, middle)).toBe(255)
    expect(alpha(middle, width - 1)).toBe(255)
    // 범위 끝 근처는 그 사이
    const nearEdge = alpha(Math.round(width * 0.08), middle)
    expect(nearEdge).toBeGreaterThan(0)
    expect(nearEdge).toBeLessThan(255)
    // 판 가운데는 지도 가운데(장면 좌표 = m / 100)
    mesh.geometry.computeBoundingBox()
    const box = mesh.geometry.boundingBox!
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(50)
    expect((box.min.z + box.max.z) / 2).toBeCloseTo(50)
    dispose()
  })
})

describe('loadSeoulMap(웹 워커가 없을 때)', () => {
  const data: SeoulMapData = {
    version: 2,
    attribution: '© OpenStreetMap 기여자',
    bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
    detail: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
    roads: { minor: [[0, 0, 10, 0]], cycleway: [], tertiary: [], link: [], secondary: [], primary: [], trunk: [] },
    water: [],
    parks: [],
    buildings: [],
  }
  const fetchMock = vi.fn<typeof fetch>()
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  it('받지 못하면 다시 보내지 않고 바탕 없이(null) 두며, 다음에 열 때 다시 받아 도형을 만듭니다', async () => {
    vi.stubGlobal('Worker', undefined)
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }))
    expect(await loadSeoulMap(1)).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe(SEOUL_MAP_URL)

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(data), { status: 200 }))
    const layers = await loadSeoulMap(1)
    expect(layers?.roads.find((road) => road.kind === 'minor')?.mesh.index.length).toBeGreaterThan(0)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
