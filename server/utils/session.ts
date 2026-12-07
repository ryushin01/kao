// [파일 설명] 로그인 세션: 서명한 쿠키를 만들고 읽어 로그인한 사람을 알아냅니다. HMAC(비밀 키로 만든 서명) 덕분에 쿠키를 고치면 바로 알아챕니다.
// 쿠키 설정: httpOnly(자바스크립트가 읽지 못함), secure(https에서만), sameSite=lax(다른 사이트의 POST에는 쿠키를 붙이지 않음)
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import { createError, deleteCookie, getCookie, getRequestHeader, getRequestIP, getRequestURL, setCookie } from 'h3'
import { DEMO_ACCOUNTS } from '../../src/shared/api/contract'
import type { SessionUser, UserRole } from '../../src/shared/api/contract'
import { VEHICLE_SPECS } from './fleet-specs'
import { storeDegraded, useStore } from './store'
import type { UserRecord } from './store'

const COOKIE = 'kao_session'
const MAX_AGE = 7 * 24 * 3600
/** DB가 끊겼을 때 만든 데모 세션의 유지 시간(초). 서버에서 끊을 수 없는 세션이라 짧게 둡니다. */
export const FALLBACK_MAX_AGE = 3600
const FALLBACK_PREFIX = 'fallback~'

function secret() {
  const value = process.env.SESSION_SECRET
  if (value) return value
  // 실제 데이터를 다루는 운영(Vercel 운영 환경, DB를 붙인 Cloudflare Worker)에서는 누구나 아는 개발용 키로 서명하지 않습니다.
  if (process.env.VERCEL_ENV === 'production' || (process.env.CLOUDFLARE === '1' && process.env.DATABASE_URL)) {
    throw new Error('SESSION_SECRET이 설정되지 않았습니다.')
  }
  return 'kao-local-development-secret'
}

const sign = (value: string) => createHmac('sha256', secret()).update(value).digest('base64url')

/**
 * 로그인 세션
 * - 쿠키: <무작위 세션 토큰>.<서명>. 서명이 맞지 않으면 저장소를 묻지 않고 거절합니다.
 * - 저장소(sessions): 토큰의 SHA-256만 둡니다. 로그아웃하면 그 세션을 지우므로 쿠키가 새어도 서버에서 끊을 수 있습니다
 *   (0.15.0까지는 서명만 확인해 7일 동안 끊을 수 없었음). 데모 계정을 여러 사람이 함께 쓰므로 계정의 다른 세션은 그대로 둡니다.
 */
export const sessionId = (token: string) => createHash('sha256').update(token).digest('hex')

export const encodeSessionCookie = (token: string) => `${token}.${sign(token)}`

/** 쿠키에서 세션 토큰을 꺼냅니다. 형식이나 서명이 맞지 않으면 null */
export function decodeSessionCookie(value: string | undefined): string | null {
  if (!value) return null
  const dot = value.lastIndexOf('.')
  if (dot <= 0) return null
  const token = value.slice(0, dot)
  const expected = Buffer.from(sign(token))
  const actual = Buffer.from(value.slice(dot + 1))
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? token : null
}

/**
 * DB가 끊겼을 때의 데모 세션 토큰: fallback~<계정 id>~<끝나는 시각>~<무작위>. 저장소에 두지 않고 서명만으로 확인해,
 * 어느 서버리스 인스턴스에서든 같은 세션으로 읽힙니다(메모리 저장소는 인스턴스마다 따로라 세션이 섞이지 않음).
 * 데모 계정(DEMO_ACCOUNTS)만 쓸 수 있고, 로그아웃해도 서버에서 끊을 수 없어 1시간만 둡니다.
 */
export const fallbackSessionToken = (userId: string, expiresAt: number) =>
  `${FALLBACK_PREFIX}${userId}~${expiresAt.toString(36)}~${randomBytes(16).toString('base64url')}`

function fallbackSessionUser(token: string, now: number): SessionUser | null {
  const [userId, expires] = token.slice(FALLBACK_PREFIX.length).split('~')
  const expiresAt = Number.parseInt(expires ?? '', 36)
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null
  const account = DEMO_ACCOUNTS.find((item) => `user-${item.login}` === userId)
  return account
    ? toSessionUser({
        id: `user-${account.login}`,
        login: account.login,
        name: account.name,
        role: account.role,
        vehicleIds: account.vehicleIds,
        passwordHash: '',
      })
    : null
}

/**
 * DB 없이 도는 Cloudflare Workers 공개 데모인지. 요청마다 다른 Worker 인스턴스가 받아 메모리 저장소가 서로 달라,
 * 저장소에 넣은 세션을 다른 인스턴스가 모릅니다. 그래서 DB가 끊겼을 때와 같은 서명한 데모 세션을 씁니다.
 */
const statelessDemo = () => process.env.CLOUDFLARE === '1' && !process.env.DATABASE_URL

/**
 * 로그인 세션을 엽니다. 운영 DB가 끊겨 데모 시뮬레이션으로 대신하는 중이면(storeDegraded) 저장소 대신 서명한 데모 세션을 줍니다.
 * DB에 세션을 넣다가 끊긴 경우도 같습니다(메모리에 넣은 세션은 다른 인스턴스가 모름).
 */
export async function startSession(event: H3Event, userId: string, now = Date.now()) {
  let fallback = storeDegraded() || statelessDemo()
  let token = ''
  if (!fallback) {
    token = randomBytes(32).toString('base64url')
    await useStore().createSession({ id: sessionId(token), userId, createdAt: now, expiresAt: now + MAX_AGE * 1000 })
    // 넣는 사이 DB가 끊겨 대체 저장소(메모리)에 들어갔으면 다른 인스턴스가 모르는 세션이라 데모 세션으로 바꿉니다.
    fallback = storeDegraded()
  }
  if (fallback) token = fallbackSessionToken(userId, now + FALLBACK_MAX_AGE * 1000)
  setCookie(event, COOKIE, encodeSessionCookie(token), {
    httpOnly: true,
    secure: getRequestURL(event).protocol === 'https:',
    sameSite: 'lax',
    path: '/',
    maxAge: fallback ? FALLBACK_MAX_AGE : MAX_AGE,
  })
}

export async function endSession(event: H3Event) {
  const token = decodeSessionCookie(getCookie(event, COOKIE))
  if (token && !token.startsWith(FALLBACK_PREFIX)) await useStore().deleteSession(sessionId(token))
  deleteCookie(event, COOKIE, { path: '/' })
}

export function toSessionUser(user: UserRecord): SessionUser {
  return {
    id: user.id,
    login: user.login,
    name: user.name,
    role: user.role,
    vehicleIds: user.role === 'operator' ? VEHICLE_SPECS.map((vehicle) => vehicle.id) : user.vehicleIds,
  }
}

export async function readSessionUser(event: H3Event): Promise<SessionUser | null> {
  const token = decodeSessionCookie(getCookie(event, COOKIE))
  if (!token) return null
  if (token.startsWith(FALLBACK_PREFIX)) return fallbackSessionUser(token, Date.now())
  const user = await useStore().findSessionUser(sessionId(token), Date.now())
  return user ? toSessionUser(user) : null
}

export async function requireUser(event: H3Event, role?: UserRole): Promise<SessionUser> {
  const user = await readSessionUser(event)
  if (!user) throw createError({ statusCode: 401, message: '로그인이 필요합니다.' })
  if (role && user.role !== role) throw createError({ statusCode: 403, message: '이 기능을 쓸 권한이 없습니다.' })
  return user
}

/**
 * 쿠키를 쓰는 변경 요청은 같은 출처에서 온 것만 받습니다(SameSite=Lax에 더한 CSRF 방어).
 * 샌드박스 iframe 등이 보내는 `Origin: null`처럼 주소로 읽을 수 없는 출처도 막습니다.
 */
export function assertSameOrigin(event: H3Event) {
  const origin = getRequestHeader(event, 'origin')
  if (!origin) return
  let host: string | null
  try {
    host = new URL(origin).host
  } catch {
    host = null
  }
  if (host !== getRequestURL(event).host) {
    throw createError({ statusCode: 403, message: '다른 사이트에서 온 요청은 받지 않습니다.' })
  }
}

/**
 * 요청한 쪽의 주소(로그인 시도 제한에 씀). Vercel은 x-forwarded-for를 클라이언트 주소로 덮어써 믿을 수 있고, Cloudflare는 cf-connecting-ip를 쓰며,
 * 직접 띄운 서버에서는 누구나 그 헤더를 꾸밀 수 있어 연결 주소를 씁니다.
 */
export function clientAddress(event: H3Event) {
  // Cloudflare는 CF-Connecting-IP를 연결한 쪽 주소로 덮어쓰므로 믿을 수 있습니다(X-Forwarded-For는 앞 값이 그대로 남음).
  if (process.env.CLOUDFLARE === '1') return getRequestHeader(event, 'cf-connecting-ip') ?? 'unknown'
  return getRequestIP(event, { xForwardedFor: process.env.VERCEL === '1' }) ?? 'unknown'
}
