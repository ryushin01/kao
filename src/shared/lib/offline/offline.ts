// [파일 설명] 오프라인 저장(public/sw.js 서비스 워커)과 앱을 잇습니다.
// 서비스 워커는 브라우저와 네트워크 사이에 끼어 요청을 가로채는 백그라운드 스크립트입니다. 받은 화면·빌드 조각·지도·모델·글꼴을
// Cache Storage(브라우저 저장소)에 담아 두었다가, 연결이 끊기면 저장본을 대신 돌려줍니다.
// 앱은 postMessage로 서비스 워커에 "이 화면을 저장해", "이 사람 것은 지워" 같은 부탁을 보냅니다.
import { readonly, ref } from 'vue'

/** 저장한 화면이 들어 있는 저장소 이름. public/sw.js·public/offline.html과 같아야 합니다(서비스 워커 테스트가 확인). */
export const OFFLINE_PAGE_CACHE = 'kao-pages-v1'
/** 로그인한 사람의 것(누가 로그인했는지, 마지막으로 받은 실시간 상태)을 두는 저장소. public/sw.js와 같아야 합니다. */
export const OFFLINE_PRIVATE_CACHE = 'kao-private-v1'
// 마지막 실시간 상태를 저장할 가짜 주소(Cache Storage는 요청 주소를 열쇠로 씁니다)
const LAST_FRAME_KEY = '/__kao/last-frame'
/** 마지막 실시간 상태를 쓰는 기한. 로그인해야 보이는 화면의 저장본(세션 유지 기간 7일)과 같습니다. */
const LAST_FRAME_MAX_AGE = 7 * 24 * 60 * 60 * 1000
const SERVICE_WORKER_URL = '/sw.js'

/** 로그인해야 보이는 화면(관제 센터·탈것 상세)인지. 로그아웃·세션 만료 때 이런 저장본을 지웁니다. */
export const isPrivatePagePath = (path: string) => path === '/fleet' || path.startsWith('/fleet/')

// 브라우저 연결 상태(전역). 서버 렌더링 결과와 맞추려고 처음에는 온라인으로 둡니다.
const online = ref(true)
let watchingOnline = false

/**
 * 브라우저의 연결 상태를 따라갑니다. 서버가 그린 화면과 어긋나지 않게 마운트한 뒤에 부릅니다.
 * 앱 전체에서 한 번만 걸고 떼지 않는 리스너라 AbortController를 쓰지 않습니다.
 */
export function initOnlineStatus() {
  if (watchingOnline || typeof window === 'undefined') return
  watchingOnline = true
  online.value = navigator.onLine
  window.addEventListener('online', () => (online.value = true))
  window.addEventListener('offline', () => (online.value = false))
}

/** 연결 상태를 읽기 전용으로 돌려줍니다(헤더의 오프라인 안내 등). */
export function useOnline() {
  return readonly(online)
}

// 서비스 워커를 쓸 수 있는 환경인지(서버 렌더링·옛 브라우저 제외)
const supportsServiceWorker = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator

// Performance API가 기록한 자원 목록 가운데 이 사이트(같은 출처)의 주소만 고릅니다. 외부 주소는 저장하지 않습니다.
const sameOriginResources = (entries: PerformanceEntryList) => {
  const prefix = `${window.location.origin}/`
  return entries.map((entry) => entry.name).filter((name) => name.startsWith(prefix))
}

/** 이 화면과, 화면이 이미 받은 같은 사이트 자원(서비스 워커가 맡기 전에 받은 빌드 조각·글꼴·모델)을 저장하게 합니다. */
function postSavePage(worker: ServiceWorker | null | undefined) {
  if (!worker) return
  const resources = sameOriginResources(performance.getEntriesByType('resource'))
  worker.postMessage({ type: 'save-page', url: window.location.pathname, resources })
}

// 나중에 받은 자원을 모아 두는 바구니와 한꺼번에 보내는 타이머
let pendingResources = new Set<string>()
let flushTimer: ReturnType<typeof setTimeout> | undefined

// 모아 둔 자원 주소를 지금 일하는 서비스 워커에 한 번에 보냅니다.
async function flushResources() {
  const worker = (await navigator.serviceWorker.getRegistration().catch(() => undefined))?.active
  if (!worker || pendingResources.size === 0) return
  worker.postMessage({ type: 'save-resources', resources: [...pendingResources] })
  pendingResources = new Set()
}

/**
 * 화면이 나중에 받는 자원(3D 지도의 three.js 조각, 미리 받는 다음 화면 조각 등)도 모아 2초마다 한꺼번에 알립니다.
 * 서비스 워커가 맡기 직전에 받기 시작한 것도 빠지지 않게 하고, 이미 저장한 것은 서비스 워커가 건너뜁니다.
 */
function watchResources() {
  if (typeof PerformanceObserver === 'undefined') return
  // PerformanceObserver: 새 자원을 받을 때마다 알려 주는 관찰자
  new PerformanceObserver((list) => {
    for (const name of sameOriginResources(list.getEntries())) pendingResources.add(name)
    // ??=: 타이머가 없을 때만 새로 겁니다(2초 안에 들어온 것은 한 번에 보냄).
    flushTimer ??= setTimeout(() => {
      flushTimer = undefined
      void flushResources()
    }, 2000)
  }).observe({ type: 'resource' })
}

/**
 * 서비스 워커를 등록하고, 켜지면 지금 화면을 저장하게 합니다. 서비스 워커를 쓸 수 없으면 온라인에서만 씁니다.
 * 웹 푸시도 같은 서비스 워커를 씁니다(같은 주소로 다시 등록해도 하나).
 */
export async function registerOfflineSupport() {
  if (!supportsServiceWorker()) return
  try {
    await navigator.serviceWorker.register(SERVICE_WORKER_URL)
    watchResources()
    // ready: 서비스 워커가 활성화될 때까지 기다리는 Promise
    postSavePage((await navigator.serviceWorker.ready).active)
  } catch {
    // 등록하지 못하면(사생활 보호 모드 등) 오프라인 저장 없이 씁니다.
  }
}

/** 앱 안에서 화면을 옮긴 뒤 부릅니다. 화면을 옮겨도 HTML 요청이 없으므로(SPA 이동) 서비스 워커가 따로 받아 저장합니다. */
export async function savePageForOffline() {
  if (!supportsServiceWorker()) return
  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  postSavePage(registration?.active)
}

/**
 * 로그인한 사람과 그 사람의 첫 화면을 서비스 워커에 알립니다. 다른 사람이 로그인하면 서비스 워커가 이전 사람의 저장본을 지우고,
 * 오프라인에서 /fleet(홈 화면 앱의 시작 주소)을 열면 이 첫 화면(회원은 자기 탈것)으로 보냅니다.
 */
export async function rememberSignedInUser(userId: string, startPage: string) {
  if (!supportsServiceWorker()) return
  const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  if (!registration) return
  // 막 등록해 아직 active가 없으면 활성화될 때까지 기다립니다.
  const worker = registration.active ?? (await navigator.serviceWorker.ready).active
  worker?.postMessage({ type: 'set-user', userId, startPage })
}

// 저장소에 넣는 모양: 누가, 언제, 어떤 상태를 저장했는지
interface StoredFrame<T> {
  userId: string
  savedAt: number
  frame: T
}

/**
 * 마지막으로 받은 실시간 상태를 이 기기에 저장합니다. 오프라인에서 저장해 둔 화면보다 새것이면 이것을 보여 줍니다.
 * 제네릭 T: 어떤 모양이든 저장할 수 있고, 꺼낼 때 같은 T로 돌려받습니다.
 */
export async function rememberLastFrame<T>(userId: string, frame: T) {
  // Cache Storage가 없으면(서버, 옛 브라우저) 저장하지 않습니다.
  if (typeof caches === 'undefined') return
  const stored: StoredFrame<T> = { userId, savedAt: Date.now(), frame }
  const cache = await caches.open(OFFLINE_PRIVATE_CACHE)
  // JSON 글자를 Response로 감싸 가짜 주소에 넣습니다.
  await cache.put(LAST_FRAME_KEY, new Response(JSON.stringify(stored), { headers: { 'content-type': 'application/json' } }))
}

/** 저장해 둔 마지막 실시간 상태. 같은 사람이 저장했고 기한(7일) 안일 때만 돌려줍니다. */
export async function recallLastFrame<T>(userId: string): Promise<T | null> {
  // 저장소가 없으면 caches.open이 빈 저장소를 새로 만들므로 has로 먼저 확인합니다.
  if (typeof caches === 'undefined' || !(await caches.has(OFFLINE_PRIVATE_CACHE))) return null
  const response = await (await caches.open(OFFLINE_PRIVATE_CACHE)).match(LAST_FRAME_KEY)
  // 읽다가 깨진 JSON이면 null로 봅니다.
  const stored = (await response?.json().catch(() => null)) as StoredFrame<T> | null | undefined
  if (!stored || stored.userId !== userId || Date.now() - stored.savedAt > LAST_FRAME_MAX_AGE) return null
  return stored.frame
}

/**
 * 이 기기에 저장한 로그인 화면과 로그인한 사람의 것(실시간 상태 등)을 지웁니다. 로그아웃·세션 만료 때 다음 사람이 이전 계정의
 * 관제 화면을 보지 않게 합니다.
 */
export async function forgetPrivatePages() {
  if (typeof window === 'undefined') return
  // 서비스 워커가 받고 있던 로그인 화면도 저장하지 않게 알립니다.
  if (supportsServiceWorker()) navigator.serviceWorker.controller?.postMessage({ type: 'forget-private-pages' })
  if (!('caches' in window)) return
  if (await caches.has(OFFLINE_PAGE_CACHE)) {
    const cache = await caches.open(OFFLINE_PAGE_CACHE)
    // 저장한 화면 중 로그인해야 보이는 주소만 골라 지웁니다(소개·로그인 화면은 남김).
    const requests = await cache.keys()
    await Promise.all(requests.filter((request) => isPrivatePagePath(new URL(request.url).pathname)).map((request) => cache.delete(request)))
  }
  // 로그인한 사람의 저장소는 통째로 지웁니다.
  await caches.delete(OFFLINE_PRIVATE_CACHE)
}
