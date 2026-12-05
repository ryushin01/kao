// @vitest-environment node
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, defineEventHandler, send, setResponseStatus, toNodeListener } from 'h3'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { LOGIN_LIMIT_PER_ACCOUNT, LOGIN_LIMIT_PER_ADDRESS, loginAttemptKeys, loginLimits } from './login-guard'
import { assertSameOrigin, clientAddress, encodeSessionCookie, endSession, requireUser } from './session'

/** 요청마다 달라지는 세션 규칙(같은 출처, 요청 주소, 역할)을 실제 HTTP 요청으로 봅니다. */
let server: Server
let base = ''

beforeAll(async () => {
  const app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, error.statusCode)
      return send(event, JSON.stringify({ statusCode: error.statusCode, message: error.message }), 'application/json')
    },
  })
  app.use(
    '/origin',
    defineEventHandler((event) => {
      assertSameOrigin(event)
      return { ok: true }
    }),
  )
  app.use(
    '/address',
    defineEventHandler((event) => ({ address: clientAddress(event) })),
  )
  app.use(
    '/operator-only',
    defineEventHandler(async (event) => requireUser(event, 'operator')),
  )
  app.use(
    '/logout',
    defineEventHandler(async (event) => {
      await endSession(event)
      return { ok: true }
    }),
  )
  server = createServer(toNodeListener(app))
  await new Promise<void>((resolve) => server.listen(0, resolve))
  base = `http://localhost:${(server.address() as AddressInfo).port}`
})

afterAll(() => server.close())
afterEach(() => vi.unstubAllEnvs())

describe('같은 출처 확인(CSRF)', () => {
  it('Origin이 없거나 같은 호스트면 받고, 다른 사이트·읽을 수 없는 출처는 403입니다', async () => {
    expect((await fetch(`${base}/origin`)).status).toBe(200)
    expect((await fetch(`${base}/origin`, { headers: { origin: base } })).status).toBe(200)
    for (const origin of ['https://evil.example', 'null', 'not a url']) {
      expect((await fetch(`${base}/origin`, { headers: { origin } })).status).toBe(403)
    }
  })
})

describe('요청 주소', () => {
  it('Vercel에서는 x-forwarded-for를, 직접 띄운 서버에서는 연결 주소를 씁니다(꾸민 헤더를 믿지 않음)', async () => {
    const headers = { 'x-forwarded-for': '203.0.113.7' }
    const local = (await (await fetch(`${base}/address`, { headers })).json()) as { address: string }
    expect(local.address).not.toBe('203.0.113.7')
    vi.stubEnv('VERCEL', '1')
    const vercel = (await (await fetch(`${base}/address`, { headers })).json()) as { address: string }
    expect(vercel.address).toBe('203.0.113.7')
  })
})

describe('Cloudflare 요청 주소', () => {
  it('Cloudflare에서는 cf-connecting-ip를 쓰고 앞에 꾸민 x-forwarded-for는 믿지 않습니다', async () => {
    vi.stubEnv('CLOUDFLARE', '1')
    const headers = { 'x-forwarded-for': '198.51.100.9', 'cf-connecting-ip': '203.0.113.7' }
    const cloudflare = (await (await fetch(`${base}/address`, { headers })).json()) as { address: string }
    expect(cloudflare.address).toBe('203.0.113.7')
    vi.unstubAllEnvs()
  })
})

describe('권한과 로그아웃', () => {
  it('로그인하지 않았으면 401, 쿠키가 있어도 서명이 맞지 않으면 401입니다', async () => {
    expect((await fetch(`${base}/operator-only`)).status).toBe(401)
    expect((await fetch(`${base}/operator-only`, { headers: { cookie: 'kao_session=forged.sig' } })).status).toBe(401)
  })

  it('세션 쿠키 없이 로그아웃해도 쿠키를 지우고 성공합니다', async () => {
    const response = await fetch(`${base}/logout`, { method: 'POST' })
    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toMatch(/kao_session=;/)
    const signed = await fetch(`${base}/logout`, { method: 'POST', headers: { cookie: `kao_session=${encodeSessionCookie('unknown-token')}` } })
    expect(signed.status).toBe(200)
  })

  it('운영(VERCEL_ENV=production)에 SESSION_SECRET이 없으면 서명하지 않고 멈춥니다', () => {
    vi.stubEnv('SESSION_SECRET', '')
    vi.stubEnv('VERCEL_ENV', 'production')
    expect(() => encodeSessionCookie('token')).toThrow('SESSION_SECRET')
    vi.stubEnv('SESSION_SECRET', 'set')
    expect(encodeSessionCookie('token')).toMatch(/^token\./)
  })
})

describe('로그인 시도 제한 판정', () => {
  it('아이디는 대소문자 없이 주소와 묶어 세고, 제한을 넘은 쪽만 막습니다', () => {
    const keys = loginAttemptKeys('Operator', '10.0.0.1')
    expect(keys).toEqual({ account: 'login:operator|10.0.0.1', address: 'ip:10.0.0.1' })
    expect(loginLimits({}, keys)).toEqual({ account: false, address: false })
    expect(loginLimits({ [keys.account]: { count: LOGIN_LIMIT_PER_ACCOUNT + 1 }, [keys.address]: { count: LOGIN_LIMIT_PER_ACCOUNT + 1 } }, keys)).toEqual({
      account: true,
      address: false,
    })
    expect(loginLimits({ [keys.address]: { count: LOGIN_LIMIT_PER_ADDRESS + 1 } }, keys)).toEqual({ account: false, address: true })
  })
})
