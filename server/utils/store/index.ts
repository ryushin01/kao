// [파일 설명] 저장소 고르기: 환경 변수(DATABASE_URL)에 따라 Neon(Postgres) 또는 메모리 저장소를 쓰고, DB가 끊기면 대체 저장소로 넘깁니다.
// 저장소는 인터페이스(types.ts의 Store) 하나로 다루므로 API 코드는 어느 저장소인지 몰라도 됩니다.
import { createMemoryStore } from './memory'
import { createPostgresStore } from './postgres'
import { createResilientStore } from './resilient'
import type { ResilientStore } from './resilient'
import type { Store } from './types'

let store: Store | undefined
let resilient: ResilientStore | undefined

/**
 * DATABASE_URL이 있으면 Neon, 없으면 메모리 저장소. Neon에 닿지 못하면 메모리 저장소(데모 계정·시간 기반 시뮬레이션)로
 * 대신 처리하고 30초 뒤 다시 Neon을 묻습니다(resilient.ts).
 */
export function useStore(): Store {
  if (store) return store
  const url = process.env.DATABASE_URL
  if (!url) return (store = createMemoryStore())
  resilient = createResilientStore(createPostgresStore(url), () => createMemoryStore(), {
    onDegrade: (error) => console.error('DB에 연결하지 못해 데모 시뮬레이션(메모리 저장소)으로 대신합니다.', error),
  })
  return (store = resilient)
}

/** 운영 DB가 끊겨 데모 시뮬레이션(메모리 저장소)으로 대신하는 중인지. DB 없이 띄운 로컬 서버는 원래 메모리라 false */
export function storeDegraded(): boolean {
  useStore()
  return resilient?.degraded ?? false
}

/** storeDegraded와 같되, 최근 30초 안에 DB를 물은 적이 없으면 한 번 물어 확인합니다(세션 응답의 안내에 씀). */
export async function checkStoreDegraded(): Promise<boolean> {
  useStore()
  return resilient ? resilient.checkDegraded() : false
}

export type { AckOutcome, PushSubscriptionRecord, SessionRecord, Store, UserRecord } from './types'
