// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { createMemoryStore } from './memory'
import { createResilientStore, FALLBACK_RETRY_MS, isRejectedByDatabase } from './resilient'
import type { Store } from './types'

/** listActionsSince·findUserByLogin만 바꾼 저장소. down이면 Neon이 끊긴 것처럼 연결 오류를 던집니다. */
function fakePrimary() {
  const state = { down: false, calls: 0 }
  const base = createMemoryStore()
  const primary: Store = {
    ...base,
    kind: 'postgres',
    async listActionsSince(since) {
      state.calls += 1
      if (state.down) throw new Error('Error connecting to database: TypeError: fetch failed')
      return base.listActionsSince(since)
    },
    async findUserByLogin(login) {
      state.calls += 1
      if (state.down) throw new Error('Error connecting to database: TypeError: fetch failed')
      return base.findUserByLogin(login)
    },
  }
  return { primary, state }
}

describe('createResilientStore', () => {
  it('DB가 살아 있으면 DB를 쓰고 대체 저장소는 만들지 않습니다', async () => {
    const { primary, state } = fakePrimary()
    const createFallback = vi.fn(() => createMemoryStore())
    const store = createResilientStore(primary, createFallback)
    expect(await store.listActionsSince(0)).toEqual([])
    expect(state.calls).toBe(1)
    expect(store.degraded).toBe(false)
    expect(store.kind).toBe('postgres')
    expect(createFallback).not.toHaveBeenCalled()
  })

  it('DB에 닿지 못하면 같은 요청을 대체 저장소(데모 계정)로 처리하고, 30초 동안은 DB를 다시 묻지 않습니다', async () => {
    let now = 1_000_000
    const { primary, state } = fakePrimary()
    const onDegrade = vi.fn()
    const store = createResilientStore(primary, () => createMemoryStore(), { now: () => now, onDegrade })
    state.down = true

    expect((await store.findUserByLogin('operator'))?.role).toBe('operator')
    expect(store.degraded).toBe(true)
    expect(onDegrade).toHaveBeenCalledTimes(1)

    await store.listActionsSince(0)
    expect(state.calls).toBe(1)

    // 다시 연결되면 30초 뒤 첫 요청부터 DB로 돌아갑니다.
    state.down = false
    now += FALLBACK_RETRY_MS
    await store.listActionsSince(0)
    expect(state.calls).toBe(2)
    expect(store.degraded).toBe(false)
  })

  it('계속 끊겨 있으면 30초마다 한 번만 DB를 다시 묻고 그동안 안내 상태를 유지합니다', async () => {
    let now = 0
    const { primary, state } = fakePrimary()
    const onDegrade = vi.fn()
    const store = createResilientStore(primary, () => createMemoryStore(), { now: () => now, onDegrade })
    state.down = true
    await store.listActionsSince(0)
    now += FALLBACK_RETRY_MS
    await store.listActionsSince(0)
    expect(state.calls).toBe(2)
    expect(store.degraded).toBe(true)
    // 다시 물어 실패할 때마다(30초에 한 번) 기록합니다. 그 사이 요청은 기록하지 않습니다.
    expect(onDegrade).toHaveBeenCalledTimes(2)
  })

  it('DB가 요청을 읽고 거절한 오류(무결성·문법)는 대체하지 않고 그대로 던집니다', async () => {
    const { primary } = fakePrimary()
    const conflict = Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' })
    const store = createResilientStore({ ...primary, insertDevice: () => Promise.reject(conflict) }, () => createMemoryStore())
    await expect(
      store.insertDevice({
        id: 'd',
        vehicleId: 'kao-0001',
        name: 'n',
        tokenHash: 'h',
        createdAt: 0,
        revokedAt: null,
        lastSeenAt: null,
        webhookUrl: null,
        webhookSecret: null,
      }),
    ).rejects.toBe(conflict)
    expect(store.degraded).toBe(false)
  })

  it('연결 오류와 DB가 거절한 오류를 구분합니다', () => {
    expect(isRejectedByDatabase(new Error('fetch failed'))).toBe(false)
    expect(isRejectedByDatabase({ code: '57P01' })).toBe(false)
    expect(isRejectedByDatabase({ code: 'ECONNREFUSED' })).toBe(false)
    expect(isRejectedByDatabase({ code: '23505' })).toBe(true)
    expect(isRejectedByDatabase({ code: '42P01' })).toBe(true)
  })
})

describe('checkDegraded', () => {
  it('최근 30초 안에 DB가 답했으면 묻지 않고, 오래됐으면 한 번 물어 끊긴 것을 알아냅니다', async () => {
    let now = 0
    const { primary, state } = fakePrimary()
    const findUserById = vi.fn(primary.findUserById)
    const store = createResilientStore({ ...primary, findUserById: (id) => (state.down ? Promise.reject(new Error('fetch failed')) : findUserById(id)) }, () => createMemoryStore(), {
      now: () => now,
    })
    await store.listActionsSince(0)
    expect(await store.checkDegraded()).toBe(false)
    expect(findUserById).not.toHaveBeenCalled()

    state.down = true
    now += FALLBACK_RETRY_MS
    expect(await store.checkDegraded()).toBe(true)
    // 실패를 겪은 뒤 30초 동안은 다시 묻지 않습니다.
    expect(await store.checkDegraded()).toBe(true)
  })
})
