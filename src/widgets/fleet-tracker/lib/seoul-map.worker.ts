// [파일 설명] 웹 워커: 관제 지도 바탕을 메인 스레드 밖에서 만듭니다. 지도 데이터(수백 KB JSON)를 받아 풀고, 도로 띠·한강·공원·건물
// 삼각형을 typed array로 만들어 복사 없이(transfer) 돌려줍니다. 메인 스레드는 이 배열로 메시만 만듭니다.
// transfer: 배열의 메모리 소유권을 넘겨 복사하지 않습니다(넘긴 뒤 워커 쪽 배열은 비게 됨).
import { ofetch } from 'ofetch'
import { buildMapLayers, layerBuffers, MAP_FETCH_OPTIONS } from './map-geometry'
import type { SeoulMapData } from './map-geometry'

// 워커 전역(self)의 postMessage. 앱 타입 설정은 DOM 기준이라 self가 Window로 잡혀, 필요한 두 메서드 모양을 직접 적습니다.
const scope = self as unknown as {
  postMessage: (message: unknown, transfer?: Transferable[]) => void
  addEventListener: (type: 'message', listener: (event: MessageEvent<{ url: string; unit: number }>) => void) => void
}

// 메인 스레드가 보낸 { url, unit }을 받으면 일을 시작합니다.
scope.addEventListener('message', async (event) => {
  try {
    // 워커에는 Nuxt의 $fetch가 없어 ofetch를 직접 씁니다.
    const response = await ofetch.raw<SeoulMapData>(event.data.url, MAP_FETCH_OPTIONS)
    if (!response.ok || !response._data) throw new Error(`지도 데이터를 받지 못했습니다(${response.status}).`)
    const layers = buildMapLayers(response._data, event.data.unit)
    // 두 번째 인자: 소유권을 넘길 버퍼 목록
    scope.postMessage({ layers }, layerBuffers(layers))
  } catch (error) {
    // 실패하면 오류 문장만 돌려줍니다(메인 스레드가 대신 계산).
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
})
