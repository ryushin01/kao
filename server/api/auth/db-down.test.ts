// @vitest-environment node
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, send, setResponseStatus, toNodeListener } from 'h3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { encodeSessionCookie, FALLBACK_MAX_AGE, fallbackSessionToken } from '../../utils/session'
import login from './login.post'
import logout from './logout.post'
import session from './session.get'

/**
 * 배포본에서 Neon이 끊긴 경우: DATABASE_URL은 있지만 닿을 수 없는 주소(.invalid는 DNS가 늘 실패)로 띄웁니다.
 * 데모 계정으로 로그인해 세션이 이어지고, 세션 응답이 데모 시뮬레이션 안내를 켜는지 봅니다.
 */
let server: Server
let base = ''

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgresql://kao:kao@kao-neon-down.invalid/kao')
  vi.stubEnv('VERCEL', '1')
  const app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, error.statusCode)
      return send(event, JSON.stringify({ statusCode: error.statusCode, message: error.message }), 'application/json')
    },
  })
  app.use('/api/auth/login', login)
  app.use('/api/auth/logout', logout)
  app.use('/api/auth/session', session)
  server = createServer(toNodeListener(app))
  await new Promise<void>((resolve) => server.listen(0, resolve))
  base = `http://localhost:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.close()
  vi.unstubAllEnvs()
})

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.9.0.1', ...headers },
    body: JSON.stringify(body),
  })

const setCookie = (response: Response) => response.headers.get('set-cookie') ?? ''
const sessionCookie = (response: Response) => /kao_session=([^;]+)/.exec(setCookie(response))?.[1] ?? ''

async function sessionOf(cookie: string) {
  const response = await fetch(`${base}/api/auth/session`, { headers: cookie ? { cookie: `kao_session=${cookie}` } : {} })
  expect(response.status).toBe(200)
  return (await response.json()) as { user: { login: string; role: string } | null; demoFallback: boolean }
}

describe('Neon이 끊긴 배포본', { timeout: 30_000 }, () => {
  it('데모 계정으로 로그인하면 데모 세션(1시간)이 열리고, 세션 응답이 데모 시뮬레이션 안내를 켭니다', async () => {
    const response = await post('/api/auth/login', { login: 'operator', password: 'kao-demo-2026' })
    expect(response.status).toBe(200)
    expect(setCookie(response)).toContain(`Max-Age=${FALLBACK_MAX_AGE}`)
    const cookie = sessionCookie(response)
    const current = await sessionOf(cookie)
    expect(current.user).toMatchObject({ login: 'operator', role: 'operator' })
    expect(current.demoFallback).toBe(true)
    expect((await sessionOf('')).demoFallback).toBe(true)

    expect((await post('/api/auth/logout', {}, { cookie: `kao_session=${cookie}` })).status).toBe(200)
  })

  it('회원 데모 계정도 자기 탈것만 가진 세션으로 들어갑니다', async () => {
    const cookie = sessionCookie(await post('/api/auth/login', { login: 'member01', password: 'kao-demo-2026' }))
    const current = await sessionOf(cookie)
    expect(current.user).toMatchObject({ login: 'member01', role: 'member' })
  })

  it('비밀번호가 틀리면 그대로 401입니다', async () => {
    expect((await post('/api/auth/login', { login: 'operator', password: 'wrong' })).status).toBe(401)
  })

  it('끝난 데모 세션과 서명이 맞지 않는 데모 세션은 로그인하지 않은 것으로 봅니다', async () => {
    expect((await sessionOf(encodeSessionCookie(fallbackSessionToken('user-operator', Date.now() - 1000)))).user).toBeNull()
    const forged = `${fallbackSessionToken('user-operator', Date.now() + 60_000)}.forged`
    expect((await sessionOf(forged)).user).toBeNull()
    expect((await sessionOf(encodeSessionCookie(fallbackSessionToken('user-nobody', Date.now() + 60_000)))).user).toBeNull()
  })

  it('DB 세션 쿠키는 확인할 수 없어 로그인하지 않은 것으로 보고 오류를 내지 않습니다', async () => {
    expect((await sessionOf(encodeSessionCookie('db-session-token'))).user).toBeNull()
  })
})
