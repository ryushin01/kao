import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchHistory, login, logout, sendRemoteAction } from './client'

const fetchMock = vi.fn<typeof fetch>()
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

describe('API 요청($fetch)', () => {
  it('로그인은 JSON 본문을 POST로 한 번 보내고 서버가 준 사람을 돌려줍니다', async () => {
    const user = { id: 'user-operator', login: 'operator', name: '관제 요원', role: 'operator', vehicleIds: [] }
    fetchMock.mockResolvedValue(json({ user }))
    await expect(login({ login: 'operator', password: 'pw' })).resolves.toEqual({ user })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/auth/login')
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(init?.body).toBe(JSON.stringify({ login: 'operator', password: 'pw' }))
  })

  it('실패하면 서버의 안내 문구를 오류로 올립니다', async () => {
    fetchMock.mockResolvedValue(json({ message: '아이디 또는 비밀번호가 맞지 않습니다.' }, 401))
    await expect(login({ login: 'operator', password: 'x' })).rejects.toThrow('아이디 또는 비밀번호가 맞지 않습니다.')
  })

  it('원격 조치는 서버가 503이어도 다시 보내지 않습니다(확인한 뒤 한 번만)', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 503 }))
    await expect(sendRemoteAction('kao-0001', { issueId: 'issue-1', action: 'cooling-mode' })).rejects.toThrow(
      '요청이 실패했습니다. (503)',
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/vehicles/kao-0001/actions')
  })

  it('이력(GET)도 다시 보내지 않고, 끊기면 브라우저가 준 오류를 그대로 올립니다', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(fetchHistory('kao-0001', 'speed', 30)).rejects.toThrow(new TypeError('Failed to fetch'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/vehicles/kao-0001/history?metric=speed&minutes=30')
  })

  it('본문 없는 POST(로그아웃)도 보냅니다', async () => {
    fetchMock.mockResolvedValue(json({ ok: true }))
    await expect(logout()).resolves.toEqual({ ok: true })
    expect(fetchMock.mock.calls[0]![1]?.method).toBe('POST')
  })
})
