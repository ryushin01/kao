// @vitest-environment node
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, send, setResponseStatus, toNodeListener } from 'h3'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { useStore } from '../../utils/store'
import notify from './notify.get'

let server: Server
let base = ''

beforeAll(async () => {
  vi.stubEnv('CRON_SECRET', 'cron-test-secret')
  const app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, error.statusCode)
      return send(event, JSON.stringify({ statusCode: error.statusCode }), 'application/json')
    },
  })
  app.use('/api/cron/notify', notify)
  server = createServer(toNodeListener(app))
  await new Promise<void>((resolve) => server.listen(0, resolve))
  base = `http://localhost:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.close()
  vi.unstubAllEnvs()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const call = (authorization?: string) => fetch(`${base}/api/cron/notify`, { headers: authorization ? { authorization } : {} })

/** 한국 시간 hh:mm(오늘 날짜는 상관없음) */
const kst = (hours: number, minutes: number) => Date.UTC(2026, 10, 20, hours - 9, minutes)

describe('크론 알림(/api/cron/notify)', () => {
  it('CRON_SECRET이 맞지 않거나 없으면 401입니다(길이가 달라도 같은 방법으로 비교)', async () => {
    expect((await call()).status).toBe(401)
    expect((await call('Bearer wrong')).status).toBe(401)
    expect((await call('Bearer cron-test-secret-but-longer')).status).toBe(401)
  })

  it('비밀이 설정되지 않은 서버는 어떤 요청도 받지 않습니다', async () => {
    vi.stubEnv('CRON_SECRET', '')
    expect((await call('Bearer ')).status).toBe(401)
    vi.stubEnv('CRON_SECRET', 'cron-test-secret')
  })

  it('맞으면 위험 알림을 확인하고, 한국 시간 4시대(10분)에만 오래된 기록을 지웁니다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const prune = vi.spyOn(useStore(), 'pruneRecords')
    vi.setSystemTime(kst(13, 0))
    const daytime = (await (await call('Bearer cron-test-secret')).json()) as { pruned: boolean }
    expect(daytime.pruned).toBe(false)
    expect(prune).not.toHaveBeenCalled()

    vi.setSystemTime(kst(4, 5))
    expect(((await (await call('Bearer cron-test-secret')).json()) as { pruned: boolean }).pruned).toBe(true)
    expect(prune).toHaveBeenCalledTimes(1)
  })

  it('기록 지우기가 실패해도 알림 결과는 돌려주고 pruned: false로 알립니다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(useStore(), 'pruneRecords').mockRejectedValue(new Error('db down'))
    vi.setSystemTime(kst(4, 1))
    const response = await call('Bearer cron-test-secret')
    expect(response.status).toBe(200)
    expect(((await response.json()) as { pruned: boolean }).pruned).toBe(false)
  })
})
