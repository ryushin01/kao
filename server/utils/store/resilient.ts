// [파일 설명] 운영 DB가 끊겨도 화면이 비지 않게 하는 '대체 저장소' 감싸개(회로 차단기 패턴과 비슷).
import type { Store } from './types'

/** DB에 닿지 못한 뒤 다시 DB를 물어보기까지 기다리는 시간. 그동안은 묻지 않고 바로 대체 저장소를 씁니다. */
export const FALLBACK_RETRY_MS = 30_000

/**
 * 연결 문제가 아니라 DB가 요청을 읽고 거절한 오류(SQLSTATE 22 자료·23 무결성·42 문법·권한)는 대체하지 않고 그대로 던집니다.
 * 이런 오류를 대체 저장소로 넘기면 버그나 중복 저장이 조용히 묻힙니다.
 */
export function isRejectedByDatabase(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false
  const { code } = error
  return typeof code === 'string' && /^(?:22|23|42)[0-9A-Z]{3}$/.test(code)
}

export interface ResilientStore extends Store {
  /** 지금 DB 대신 대체 저장소(메모리·데모 시뮬레이션)를 쓰는 중인지 */
  readonly degraded: boolean
  /**
   * DB에 닿는지 확인한 뒤 degraded를 돌려줍니다. 최근 retryAfterMs 안에 DB가 답했거나 실패를 겪었으면 묻지 않고,
   * 아니면 가벼운 조회(계정 하나를 기본 키로 찾기)를 한 번 보냅니다. 세션 응답처럼 저장소를 거치지 않는 요청에서도
   * 끊긴 것을 알리기 위해 씁니다.
   */
  checkDegraded(): Promise<boolean>
}

export interface ResilientStoreOptions {
  retryAfterMs?: number
  now?: () => number
  /** DB에 닿지 못해 대체 저장소로 바꿀 때 한 번 부릅니다(다시 연결된 뒤 또 끊기면 또 부름). */
  onDegrade?: (error: unknown) => void
}

/**
 * 운영 DB(Neon)가 끊겨도 화면이 비지 않게 하는 저장소입니다. 먼저 DB에 묻고, 닿지 못하면(네트워크·DNS·Neon 장애·한도)
 * 대체 저장소(메모리, 데모 계정과 시간 기반 시뮬레이션)로 같은 요청을 처리합니다. 한 번 실패하면 retryAfterMs 동안은 DB를
 * 묻지 않고(요청마다 연결 시간 초과를 기다리지 않게) 그 뒤 첫 요청에서 다시 DB를 물어 돌아옵니다.
 * 대체 저장소는 만들 때 비용(데모 계정 비밀번호 해시)이 있어 처음 필요할 때 만듭니다.
 */
export function createResilientStore(primary: Store, createFallback: () => Store, options: ResilientStoreOptions = {}): ResilientStore {
  const retryAfterMs = options.retryAfterMs ?? FALLBACK_RETRY_MS
  const now = options.now ?? (() => Date.now())
  let fallback: Store | undefined
  let degradedUntil = 0
  let primaryOkAt = Number.NEGATIVE_INFINITY
  const useFallback = () => (fallback ??= createFallback())

  async function run<T>(operation: (store: Store) => Promise<T>): Promise<T> {
    if (now() < degradedUntil) return operation(useFallback())
    try {
      const result = await operation(primary)
      primaryOkAt = now()
      return result
    } catch (error) {
      if (isRejectedByDatabase(error)) throw error
      if (now() >= degradedUntil) options.onDegrade?.(error)
      degradedUntil = now() + retryAfterMs
      return operation(useFallback())
    }
  }

  return {
    get kind() {
      return primary.kind
    },
    get degraded() {
      return now() < degradedUntil
    },
    async checkDegraded() {
      if (now() >= degradedUntil && now() - primaryOkAt >= retryAfterMs) await run((store) => store.findUserById('user-operator'))
      return now() < degradedUntil
    },
    listActionsSince: (since) => run((store) => store.listActionsSince(since)),
    insertAction: (record) => run((store) => store.insertAction(record)),
    expireCommands: (issueId, at) => run((store) => store.expireCommands(issueId, at)),
    takeCommands: (vehicleId, at) => run((store) => store.takeCommands(vehicleId, at)),
    ackCommand: (input) => run((store) => store.ackCommand(input)),
    markCommandDelivered: (id, at) => run((store) => store.markCommandDelivered(id, at)),
    findDeviceByTokenHash: (tokenHash) => run((store) => store.findDeviceByTokenHash(tokenHash)),
    listWebhookDevices: (vehicleId) => run((store) => store.listWebhookDevices(vehicleId)),
    touchDevice: (id, at) => run((store) => store.touchDevice(id, at)),
    insertDevice: (record) => run((store) => store.insertDevice(record)),
    revokeDevice: (id, at) => run((store) => store.revokeDevice(id, at)),
    findUserByLogin: (login) => run((store) => store.findUserByLogin(login)),
    findUserById: (id) => run((store) => store.findUserById(id)),
    createSession: (record) => run((store) => store.createSession(record)),
    findSessionUser: (id, at) => run((store) => store.findSessionUser(id, at)),
    deleteSession: (id) => run((store) => store.deleteSession(id)),
    reserveLoginAttempt: (keys, at, windowMs) => run((store) => store.reserveLoginAttempt(keys, at, windowMs)),
    releaseLoginAttempt: (key, windowStart) => run((store) => store.releaseLoginAttempt(key, windowStart)),
    resetLoginAttempts: (key) => run((store) => store.resetLoginAttempts(key)),
    pruneRecords: (at) => run((store) => store.pruneRecords(at)),
    savePushSubscription: (record) => run((store) => store.savePushSubscription(record)),
    deletePushSubscription: (endpoint, userId) => run((store) => store.deletePushSubscription(endpoint, userId)),
    listPushSubscriptions: () => run((store) => store.listPushSubscriptions()),
    claimDelivery: (issueId, endpoint) => run((store) => store.claimDelivery(issueId, endpoint)),
    releaseDelivery: (issueId, endpoint) => run((store) => store.releaseDelivery(issueId, endpoint)),
    insertReading: (reading) => run((store) => store.insertReading(reading)),
    listReadingsSince: (since) => run((store) => store.listReadingsSince(since)),
    listVehicleReadings: (vehicleId, from, to) => run((store) => store.listVehicleReadings(vehicleId, from, to)),
    latestReadingAt: (vehicleId) => run((store) => store.latestReadingAt(vehicleId)),
    lastPositionedReading: (vehicleId, since) => run((store) => store.lastPositionedReading(vehicleId, since)),
    deleteReadingsBefore: (before) => run((store) => store.deleteReadingsBefore(before)),
    listLiveIssues: (since) => run((store) => store.listLiveIssues(since)),
    listOpenLiveIssues: (vehicleId) => run((store) => store.listOpenLiveIssues(vehicleId)),
    liveIssueWatermarks: (vehicleId) => run((store) => store.liveIssueWatermarks(vehicleId)),
    insertLiveIssue: (record) => run((store) => store.insertLiveIssue(record)),
    updateLiveIssue: (record, expectedCheckedAt) => run((store) => store.updateLiveIssue(record, expectedCheckedAt)),
  }
}
