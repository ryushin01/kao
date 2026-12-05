// @vitest-environment node
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, send, setResponseStatus, toNodeListener } from 'h3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import login from './login.post'
import session from './session.get'

/** DB 없이 도는 Cloudflare Workers 공개 데모: 세션이 저장소가 아니라 서명한 쿠키에 있어 어느 인스턴스에서나 읽혀야 합니다. */
let server: Server
let base = ''

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', '')
  vi.stubEnv('CLOUDFLARE', '1')
  const app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, error.statusCode)
      return send(event, JSON.stringify({ statusCode: error.statusCode, message: error.message }), 'application/json')
    },
  })
  app.use('/api/auth/login', login)
  app.use('/api/auth/session', session)
  server = createServer(toNodeListener(app))
  await new Promise<void>((resolve) => server.listen(0, resolve))
  base = `http://localhost:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.close()
  vi.unstubAllEnvs()
})

describe('DB 없는 Cloudflare 데모', { timeout: 30_000 }, () => {
  it('로그인하면 서명한 데모 세션(fallback)을 주고 세션 응답이 그 사용자를 돌려줍니다', async () => {
    const response = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.9.1.1' },
      body: JSON.stringify({ login: 'operator', password: 'kao-demo-2026' }),
    })
    expect(response.status).toBe(200)
    const cookie = /kao_session=([^;]+)/.exec(response.headers.get('set-cookie') ?? '')?.[1] ?? ''
    expect(decodeURIComponent(cookie)).toMatch(/^fallback~user-operator~/)
    const current = (await (await fetch(`${base}/api/auth/session`, { headers: { cookie: `kao_session=${cookie}` } })).json()) as {
      user: { login: string } | null
    }
    expect(current.user?.login).toBe('operator')
  })
})
