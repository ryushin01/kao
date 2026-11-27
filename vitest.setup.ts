import { $fetch } from 'ofetch'

// Nuxt는 앱·서버에 ofetch를 전역 $fetch로 둡니다. 테스트에서도 같게 두고, 각 테스트는 그 아래의 fetch를 흉내 냅니다.
// (vi.stubGlobal이 아니라 직접 넣어 vi.unstubAllGlobals()에 지워지지 않게 합니다.)
Object.assign(globalThis, { $fetch })
