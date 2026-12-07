// @vitest-environment node
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, defineEventHandler, toNodeListener } from 'h3'
import { describe, expect, it, vi } from 'vitest'

/** 세션을 넣는 사이 DB가 끊겨 대체 저장소(메모리)에 들어간 경우를 흉내 냅니다. */
const state = vi.hoisted(() => ({ degraded: false, created: 0 }))
vi.mock('./store', () => ({
  storeDegraded: () => state.degraded,
  useStore: () => ({
    createSession: async () => {
      state.created += 1
      state.degraded = true
    },
  }),
}))

const { startSession } = await import('./session')

describe('로그인 세션 열기', () => {
  it('세션을 넣는 사이 DB가 끊기면, 다른 인스턴스도 읽을 수 있는 서명한 데모 세션(1시간)을 줍니다', async () => {
    const app = createApp()
    app.use(defineEventHandler((event) => startSession(event, 'user-operator').then(() => ({ ok: true }))))
    const server = createServer(toNodeListener(app))
    await new Promise<void>((resolve) => server.listen(0, resolve))
    try {
      const { port } = server.address() as AddressInfo
      const response = await fetch(`http://localhost:${port}/`)
      const cookie = response.headers.get('set-cookie') ?? ''
      expect(state.created).toBe(1)
      expect(decodeURIComponent(cookie)).toContain('kao_session=fallback~user-operator~')
      expect(cookie).toContain('Max-Age=3600')
    } finally {
      server.close()
    }
  })
})
