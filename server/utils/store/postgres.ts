// [파일 설명] Neon(서버리스 Postgres) 저장소. @neondatabase/serverless는 HTTP로 SQL을 보내 Workers처럼 TCP 연결이 어려운 곳에서도 씁니다.
// SQL은 태그 템플릿(sql`… ${값}`)으로 써서 값이 자동으로 매개변수가 됩니다(SQL 주입 방지). 표 구조는 server/db/schema.sql
import { neon } from '@neondatabase/serverless'
import type { ActionCode, Severity, UserRole } from '../../../src/shared/api/contract'
import { RETENTION } from '../retention'
import { ACK_TIMEOUT } from '../sim/live'
import type { ActionRecord, AckResult, LiveIssueRecord, LiveReading } from '../sim/types'
import type { DeviceRecord, Store, UserRecord } from './types'

interface UserRow {
  id: string
  login: string
  name: string
  role: UserRole
  vehicle_ids: string[]
  password_hash: string
}

interface ActionRow {
  id: string
  issue_id: string
  vehicle_id: string
  action: ActionCode
  sent_at: string
  delivered_at: string | null
  acked_at: string | null
  ack_result: AckResult | null
  ack_message: string | null
}

interface DeviceRow {
  id: string
  vehicle_id: string
  name: string
  token_hash: string
  created_at: string
  revoked_at: string | null
  last_seen_at: string | null
  webhook_url: string | null
  webhook_secret: string | null
}

const toDevice = (row: DeviceRow): DeviceRecord => ({
  id: row.id,
  vehicleId: row.vehicle_id,
  name: row.name,
  tokenHash: row.token_hash,
  createdAt: Number(row.created_at),
  revokedAt: row.revoked_at === null ? null : Number(row.revoked_at),
  lastSeenAt: row.last_seen_at === null ? null : Number(row.last_seen_at),
  webhookUrl: row.webhook_url,
  webhookSecret: row.webhook_secret,
})

interface ReadingRow {
  vehicle_id: string
  at: string
  speed: number | null
  metrics: Record<string, number>
  lat: number | null
  lng: number | null
  route_progress: number | null
  odometer: number | null
}

interface LiveIssueRow {
  id: string
  vehicle_id: string
  metric_key: string
  severity: Severity
  detected_at: string
  cleared_at: string | null
  resolved_at: string | null
  checked_at: string
}

const toUser = (row: UserRow): UserRecord => ({
  id: row.id,
  login: row.login,
  name: row.name,
  role: row.role,
  vehicleIds: row.vehicle_ids,
  passwordHash: row.password_hash,
})

// bigint 열은 문자열로 옵니다.
const toNumber = (value: string | null) => (value === null ? null : Number(value))

const toAction = (row: ActionRow): ActionRecord => ({
  id: row.id,
  issueId: row.issue_id,
  vehicleId: row.vehicle_id,
  action: row.action,
  sentAt: Number(row.sent_at),
  deliveredAt: toNumber(row.delivered_at),
  ack: row.ack_result ? { at: Number(row.acked_at), result: row.ack_result, message: row.ack_message } : null,
})

const toReading = (row: ReadingRow): LiveReading => ({
  vehicleId: row.vehicle_id,
  at: Number(row.at),
  speed: row.speed ?? undefined,
  metrics: row.metrics,
  position: row.lat !== null && row.lng !== null ? { lat: row.lat, lng: row.lng, progress: row.route_progress, odometer: row.odometer ?? 0 } : undefined,
})

const toLiveIssue = (row: LiveIssueRow): LiveIssueRecord => ({
  id: row.id,
  vehicleId: row.vehicle_id,
  metricKey: row.metric_key,
  severity: row.severity,
  detectedAt: Number(row.detected_at),
  clearedAt: toNumber(row.cleared_at),
  resolvedAt: toNumber(row.resolved_at),
  checkedAt: Number(row.checked_at),
})

/** Neon(Postgres) 저장소. 서버리스 함수에서 HTTP로 질의합니다. */
export function createPostgresStore(url: string): Store {
  const sql = neon(url)
  return {
    kind: 'postgres',
    async listActionsSince(since) {
      const rows = (await sql`
        select id, issue_id, vehicle_id, action, sent_at, delivered_at, acked_at, ack_result, ack_message
        from remote_actions where sent_at >= ${since} order by sent_at
      `) as ActionRow[]
      return rows.map(toAction)
    },
    async insertAction(record) {
      // 응답을 기다리는 조치가 이미 있으면(remote_actions_pending_issue) 넣지 않습니다.
      const rows = await sql`
        insert into remote_actions (id, issue_id, vehicle_id, action, sent_at, user_id)
        values (${record.id}, ${record.issueId}, ${record.vehicleId}, ${record.action}, ${record.sentAt}, ${record.userId})
        on conflict do nothing
        returning id
      `
      return rows.length > 0
    },
    async expireCommands(issueId, now) {
      await sql`
        update remote_actions set ack_result = 'timeout', acked_at = sent_at + ${ACK_TIMEOUT}
        where issue_id = ${issueId} and issue_id like 'live-%' and ack_result is null and sent_at <= ${now - ACK_TIMEOUT}
      `
    },
    async takeCommands(vehicleId, now) {
      const rows = (await sql`
        update remote_actions set delivered_at = coalesce(delivered_at, ${now})
        where vehicle_id = ${vehicleId} and issue_id like 'live-%' and ack_result is null and sent_at > ${now - ACK_TIMEOUT}
        returning id, issue_id, vehicle_id, action, sent_at, delivered_at, acked_at, ack_result, ack_message
      `) as ActionRow[]
      return rows.map(toAction).sort((a, b) => a.sentAt - b.sentAt)
    },
    async markCommandDelivered(id, now) {
      await sql`update remote_actions set delivered_at = coalesce(delivered_at, ${now}) where id = ${id}`
    },
    async findDeviceByTokenHash(tokenHash) {
      const rows = (await sql`select * from devices where token_hash = ${tokenHash} and revoked_at is null`) as DeviceRow[]
      return rows[0] ? toDevice(rows[0]) : null
    },
    async listWebhookDevices(vehicleId) {
      const rows = (await sql`
        select * from devices where vehicle_id = ${vehicleId} and revoked_at is null and webhook_url is not null order by created_at
      `) as DeviceRow[]
      return rows.map(toDevice)
    },
    async touchDevice(id, now) {
      await sql`update devices set last_seen_at = ${now} where id = ${id}`
    },
    async insertDevice(record) {
      await sql`
        insert into devices (id, vehicle_id, name, token_hash, created_at, revoked_at, last_seen_at, webhook_url, webhook_secret)
        values (${record.id}, ${record.vehicleId}, ${record.name}, ${record.tokenHash}, ${record.createdAt}, ${record.revokedAt},
          ${record.lastSeenAt}, ${record.webhookUrl}, ${record.webhookSecret})
      `
    },
    async revokeDevice(id, now) {
      const rows = await sql`update devices set revoked_at = ${now} where id = ${id} and revoked_at is null returning id`
      return rows.length > 0
    },
    async ackCommand({ id, vehicleId, ack, now }) {
      const rows = await sql`
        update remote_actions set acked_at = ${ack.at}, ack_result = ${ack.result}, ack_message = ${ack.message}
        where id = ${id} and vehicle_id = ${vehicleId} and issue_id like 'live-%' and ack_result is null and sent_at > ${now - ACK_TIMEOUT}
        returning id
      `
      if (rows.length > 0) return 'ok'
      const existing = await sql`select id from remote_actions where id = ${id} and vehicle_id = ${vehicleId} and issue_id like 'live-%'`
      return existing.length > 0 ? 'closed' : 'missing'
    },
    async findUserByLogin(login) {
      const rows = (await sql`select * from users where login = ${login}`) as UserRow[]
      return rows[0] ? toUser(rows[0]) : null
    },
    async findUserById(id) {
      const rows = (await sql`select * from users where id = ${id}`) as UserRow[]
      return rows[0] ? toUser(rows[0]) : null
    },
    async createSession(record) {
      await sql`
        insert into sessions (id, user_id, created_at, expires_at)
        values (${record.id}, ${record.userId}, ${record.createdAt}, ${record.expiresAt})
      `
    },
    async findSessionUser(id, now) {
      // 요청마다 한 번 묻습니다(이전에 계정만 찾던 것과 같은 질의 수).
      const rows = (await sql`
        select u.* from sessions s join users u on u.id = s.user_id where s.id = ${id} and s.expires_at > ${now}
      `) as UserRow[]
      return rows[0] ? toUser(rows[0]) : null
    },
    async deleteSession(id) {
      await sql`delete from sessions where id = ${id}`
    },
    async reserveLoginAttempt(keys, now, windowMs) {
      // 키마다 한 행을 올립니다. 같은 키는 행 잠금으로 차례로 처리되어, 동시에 몰려도 수가 하나씩 커집니다.
      const rows = (await sql`
        insert into login_throttle (key, window_start, count)
        select key, ${now}, 1 from unnest(${keys}::text[]) as key
        on conflict (key) do update set
          count = case when login_throttle.window_start <= ${now - windowMs} then 1 else login_throttle.count + 1 end,
          window_start = case when login_throttle.window_start <= ${now - windowMs} then ${now} else login_throttle.window_start end
        returning key, count, window_start
      `) as Array<{ key: string; count: number; window_start: string }>
      return Object.fromEntries(rows.map((row) => [row.key, { count: row.count, windowStart: Number(row.window_start) }]))
    },
    async releaseLoginAttempt(key, windowStart) {
      // 예약한 창이 그대로일 때만 내립니다(그사이 새 창이 열렸으면 그 수는 건드리지 않음).
      await sql`update login_throttle set count = greatest(count - 1, 0) where key = ${key} and window_start = ${windowStart}`
    },
    async resetLoginAttempts(key) {
      await sql`delete from login_throttle where key = ${key}`
    },
    async pruneRecords(now) {
      await sql`delete from telemetry_readings where at < ${now - RETENTION.readings}`
      await sql`delete from login_throttle where window_start < ${now - RETENTION.loginAttempts}`
      await sql`delete from remote_actions where sent_at < ${now - RETENTION.actions}`
      await sql`delete from live_issues where resolved_at < ${now - RETENTION.liveIssues}`
      await sql`delete from push_deliveries where sent_at < to_timestamp(${(now - RETENTION.deliveries) / 1000})`
      await sql`delete from sessions where expires_at < ${now}`
    },
    async savePushSubscription(record) {
      await sql`
        insert into push_subscriptions (endpoint, p256dh, auth, user_id)
        values (${record.endpoint}, ${record.p256dh}, ${record.auth}, ${record.userId})
        on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id
      `
    },
    async deletePushSubscription(endpoint, userId) {
      await sql`delete from push_subscriptions where endpoint = ${endpoint} and user_id = ${userId}`
    },
    async listPushSubscriptions() {
      const rows = (await sql`
        select s.endpoint, s.p256dh, s.auth, s.user_id, u.role, u.vehicle_ids
        from push_subscriptions s join users u on u.id = s.user_id
      `) as Array<{ endpoint: string; p256dh: string; auth: string; user_id: string; role: UserRole; vehicle_ids: string[] }>
      return rows.map((row) => ({
        endpoint: row.endpoint,
        p256dh: row.p256dh,
        auth: row.auth,
        userId: row.user_id,
        role: row.role,
        vehicleIds: row.vehicle_ids,
      }))
    },
    async claimDelivery(issueId, endpoint) {
      const rows = await sql`
        insert into push_deliveries (issue_id, endpoint) values (${issueId}, ${endpoint}) on conflict do nothing returning issue_id
      `
      return rows.length > 0
    },
    async releaseDelivery(issueId, endpoint) {
      await sql`delete from push_deliveries where issue_id = ${issueId} and endpoint = ${endpoint}`
    },
    async insertReading(reading) {
      const position = reading.position
      await sql`
        insert into telemetry_readings (vehicle_id, at, speed, metrics, lat, lng, route_progress, odometer)
        values (
          ${reading.vehicleId}, ${reading.at}, ${reading.speed ?? null}, ${JSON.stringify(reading.metrics)},
          ${position?.lat ?? null}, ${position?.lng ?? null}, ${position?.progress ?? null}, ${position?.odometer ?? null}
        )
      `
    },
    async listReadingsSince(since) {
      const rows = (await sql`
        select vehicle_id, at, speed, metrics, lat, lng, route_progress, odometer
        from telemetry_readings where at >= ${since} order by at
      `) as ReadingRow[]
      return rows.map(toReading)
    },
    async listVehicleReadings(vehicleId, from, to) {
      const rows = (await sql`
        select vehicle_id, at, speed, metrics, lat, lng, route_progress, odometer
        from telemetry_readings where vehicle_id = ${vehicleId} and at >= ${from} and at <= ${to} order by at
      `) as ReadingRow[]
      return rows.map(toReading)
    },
    async latestReadingAt(vehicleId) {
      const rows = (await sql`select max(at) as at from telemetry_readings where vehicle_id = ${vehicleId}`) as Array<{ at: string | null }>
      return toNumber(rows[0]?.at ?? null)
    },
    async lastPositionedReading(vehicleId, since) {
      const rows = (await sql`
        select vehicle_id, at, speed, metrics, lat, lng, route_progress, odometer
        from telemetry_readings where vehicle_id = ${vehicleId} and at >= ${since} and lat is not null order by at desc limit 1
      `) as ReadingRow[]
      return rows[0] ? toReading(rows[0]) : null
    },
    async deleteReadingsBefore(before) {
      await sql`delete from telemetry_readings where at < ${before}`
    },
    async listLiveIssues(since) {
      const rows = (await sql`
        select id, vehicle_id, metric_key, severity, detected_at, cleared_at, resolved_at, checked_at
        from live_issues where resolved_at is null or resolved_at >= ${since}
      `) as LiveIssueRow[]
      return rows.map(toLiveIssue)
    },
    async listOpenLiveIssues(vehicleId) {
      const rows = (await sql`
        select id, vehicle_id, metric_key, severity, detected_at, cleared_at, resolved_at, checked_at
        from live_issues where vehicle_id = ${vehicleId} and resolved_at is null
      `) as LiveIssueRow[]
      return rows.map(toLiveIssue)
    },
    async liveIssueWatermarks(vehicleId) {
      const rows = (await sql`
        select metric_key, max(checked_at) as checked_at from live_issues where vehicle_id = ${vehicleId} group by metric_key
      `) as Array<{ metric_key: string; checked_at: string }>
      return Object.fromEntries(rows.map((row) => [row.metric_key, Number(row.checked_at)]))
    },
    async insertLiveIssue(record) {
      const rows = await sql`
        insert into live_issues (id, vehicle_id, metric_key, severity, detected_at, cleared_at, resolved_at, checked_at)
        values (
          ${record.id}, ${record.vehicleId}, ${record.metricKey}, ${record.severity}, ${record.detectedAt},
          ${record.clearedAt}, ${record.resolvedAt}, ${record.checkedAt}
        )
        on conflict do nothing
        returning id
      `
      return rows.length > 0
    },
    async updateLiveIssue(record, expectedCheckedAt) {
      const rows = await sql`
        update live_issues
        set severity = ${record.severity}, cleared_at = ${record.clearedAt}, resolved_at = ${record.resolvedAt}, checked_at = ${record.checkedAt}
        where id = ${record.id} and resolved_at is null and checked_at = ${expectedCheckedAt}
        returning id
      `
      return rows.length > 0
    },
  }
}
