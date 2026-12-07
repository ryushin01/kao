// [파일 설명] 웹 푸시 보내기: 위험 등급 문제를 볼 수 있는 사람의 구독에 알림을 보냅니다. VAPID 키(서버가 자기임을 증명하는 서명 키)가 있어야 보냅니다.
import { criticalIssues } from './sim/engine'
import { frameInput } from './fleet'
import { useStore } from './store'
import type { PushSubscriptionRecord } from './store'

let configured: boolean | null = null
let webPush: Promise<typeof import('web-push')> | undefined

/**
 * web-push는 푸시를 보낼 때만 불러옵니다. VAPID 키가 없는 공개 데모(Cloudflare Workers)에서는 Node 전용 의존성을
 * 모듈 초기화 때 읽다가 모든 API가 실패하기 때문입니다.
 */
function loadWebPush() {
  webPush ??= import('web-push').then((module) => {
    module.setVapidDetails(
      process.env.VAPID_SUBJECT ?? 'https://kao-ryushin01.ryushin01.workers.dev',
      process.env.VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!,
    )
    return module
  })
  return webPush
}

/** 브라우저 푸시 서비스 주소만 받습니다(다른 주소로 서버가 요청을 보내는 SSRF 방지). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/]

export function isPushEndpoint(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((pattern) => pattern.test(url.hostname))
  } catch {
    return false
  }
}

export function pushPublicKey() {
  return process.env.VAPID_PUBLIC_KEY ?? null
}

function ensureConfigured() {
  if (configured !== null) return configured
  const publicKey = process.env.VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  configured = Boolean(publicKey && privateKey)
  return configured
}

export interface PushPayload {
  title: string
  body: string
  url: string
  tag: string
}

/** 푸시 요청 한 건의 전체 마감(ms) */
export const PUSH_DEADLINE_MS = 8000

/**
 * 보냈으면 'sent', 구독이 사라졌으면 'gone', 일시적으로 실패하면 'failed'.
 * web-push로 암호화한 요청(VAPID 서명 포함)만 만들고, 전송은 $fetch(ofetch)로 해서 마감을 넘기면 요청 자체를 끊습니다
 * (수신 API 응답이 함수 제한 시간까지 끌리지 않게). 실패는 다음 검사 때 다시 보냅니다. 푸시 서비스가 이미 받은 알림은
 * 되돌릴 수 없어 드물게 두 번 갈 수 있지만, 알림의 tag(문제 id)가 같아 화면에는 하나로 겹칩니다.
 */
async function deliver(subscription: PushSubscriptionRecord, payload: PushPayload): Promise<'sent' | 'gone' | 'failed'> {
  if (!isPushEndpoint(subscription.endpoint)) return 'gone'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('push deadline')), PUSH_DEADLINE_MS)
  try {
    const request = (await loadWebPush()).generateRequestDetails(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      JSON.stringify(payload),
      { TTL: 600, urgency: 'high' },
    )
    // 리다이렉트는 따라가지 않습니다(허용한 푸시 서비스 밖으로 요청이 나가지 않게, SSRF 방지).
    // 재시도는 끕니다(실패는 다음 검사 때 다시 보냄). 404·410으로 만료된 구독을 지우려고 4xx·5xx는 예외 대신 상태로 받고,
    // 본문은 읽지 않고(stream) 바로 닫습니다.
    const response = await $fetch.raw(request.endpoint, {
      method: request.method,
      headers: request.headers,
      body: request.body ? new Uint8Array(request.body) : undefined,
      redirect: 'error',
      signal: controller.signal,
      retry: false,
      ignoreResponseError: true,
      responseType: 'stream',
    })
    await response.body?.cancel()
    if (response.ok) return 'sent'
    // 브라우저에서 구독을 지웠으면(404·410) 우리 쪽 기록도 지웁니다.
    if (response.status === 404 || response.status === 410) {
      await useStore().deletePushSubscription(subscription.endpoint, subscription.userId)
      return 'gone'
    }
    return 'failed'
  } catch {
    return 'failed'
  } finally {
    clearTimeout(timer)
  }
}

export async function sendTestPush(userId: string) {
  if (!ensureConfigured()) return 0
  const subscriptions = (await useStore().listPushSubscriptions()).filter((item) => item.userId === userId)
  const results = await Promise.all(
    subscriptions.map((subscription) =>
      deliver(subscription, { title: 'KAO 알림 시험', body: '위험 등급 문제가 생기면 이렇게 알려 드립니다.', url: '/', tag: 'kao-test' }),
    ),
  )
  return results.filter((result) => result === 'sent').length
}

/**
 * 위험 등급이 된 열린 문제를 볼 수 있는 사람에게 알립니다. 문제·구독마다 한 번만 보내고,
 * 일시적으로 실패하면 기록을 지워 다음 검사 때 다시 보냅니다.
 * Cloudflare Workers 크론이 5분마다 /api/cron/notify를 부르고, 관제 화면이 열려 있으면 스트림도 30초마다 부릅니다.
 */
export async function notifyCriticalIssues(now = Date.now()) {
  if (!ensureConfigured()) return { sent: 0, issues: 0, subscriptions: 0 }
  const store = useStore()
  // 구독이 없으면 알릴 사람이 없으므로 문제를 계산하지 않습니다(DB 질의 하나로 끝냄). 응답의 구독 수는 크론 워커가
  // 구독이 없는 동안 Vercel·DB를 깨우지 않는 데 씁니다(workers/notify-cron).
  const subscriptions = await store.listPushSubscriptions()
  if (subscriptions.length === 0) return { sent: 0, issues: 0, subscriptions: 0 }
  // 알림 검사는 기억해 둔 값이 아니라 DB를 새로 읽습니다(방금 열린 위험 문제를 놓치지 않게).
  const issues = criticalIssues(await frameInput(now, true))
  if (issues.length === 0) return { sent: 0, issues: 0, subscriptions: subscriptions.length }
  let sent = 0
  // 문제·구독마다 동시에 보내, 전체 시간도 요청 한 건의 마감(PUSH_DEADLINE_MS) 안팎으로 묶습니다.
  await Promise.all(
    issues.flatMap(({ vehicle, issue }) => {
      const payload: PushPayload = {
        title: `위험: ${vehicle.maker} ${vehicle.model}`,
        body: `${issue.title} — ${issue.detail}`,
        url: `/fleet/${vehicle.id}`,
        tag: issue.id,
      }
      return subscriptions
        .filter((item) => item.role === 'operator' || item.vehicleIds.includes(vehicle.id))
        .map(async (target) => {
          if (!(await store.claimDelivery(issue.id, target.endpoint))) return
          const result = await deliver(target, payload)
          if (result === 'sent') sent += 1
          else if (result === 'failed') await store.releaseDelivery(issue.id, target.endpoint)
        })
    }),
  )
  return { sent, issues: issues.length, subscriptions: subscriptions.length }
}

let lastOpportunistic = 0
let lastFailureLog = 0

/** 알림 검사가 실패하면 원인을 볼 수 있게 남기되, 인스턴스마다 1분에 한 번만 남깁니다. */
function logNotifyFailure(error: unknown) {
  const now = Date.now()
  if (now - lastFailureLog < 60_000) return
  lastFailureLog = now
  console.error('[push] 위험 알림을 검사하지 못했습니다:', error)
}

const isDue = (now: number) => {
  if (!ensureConfigured() || now - lastOpportunistic < 30_000) return false
  lastOpportunistic = now
  return true
}

/** 관제 스트림이 열려 있을 때 30초에 한 번씩 알림을 검사합니다(인스턴스마다). 스트림이 열려 있는 동안이라 기다리지 않습니다. */
export function maybeNotify(now = Date.now()) {
  if (isDue(now)) void notifyCriticalIssues(now).catch(logNotifyFailure)
}

/**
 * 실차 측정값을 받을 때도 30초에 한 번 알림을 검사합니다(인스턴스마다). 관제 화면을 보는 사람이 없고 예약 검사가 늦어도
 * 실측 위험 문제는 바로 알리기 위해서입니다. 서버리스 함수가 응답 뒤 멈추지 않도록 끝날 때까지 기다립니다.
 */
export async function notifyIfDue(now = Date.now()) {
  if (isDue(now)) await notifyCriticalIssues(now).catch(logNotifyFailure)
}
