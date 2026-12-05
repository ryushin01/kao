// 서버 API·실시간 스트림(SSE) 부하를 이 기기에서만 잽니다(CI에서는 돌리지 않음, 운영 주소에 쓰지 않음).
// DATABASE_URL 없이(메모리 저장소) 운영 빌드를 빈 포트에 띄우고, 데모 계정으로 로그인해 요청을 동시에 보냅니다.
//
//   pnpm build && pnpm load:test                 기본: 동시 20, 요청 400, 스트림 50개 15초
//   pnpm load:test --concurrency=50 --requests=1000 --streams=100 --seconds=30
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { performance } from 'node:perf_hooks'

const option = (name, fallback) => {
  const arg = process.argv.find((item) => item.startsWith(`--${name}=`))
  return arg ? Number(arg.slice(name.length + 3)) : fallback
}
const CONCURRENCY = option('concurrency', 20)
const REQUESTS = option('requests', 400)
const STREAMS = option('streams', 50)
const SECONDS = option('seconds', 15)

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })

const port = await freePort()
const origin = `http://localhost:${port}`
const env = { ...process.env, PORT: String(port), NITRO_PORT: String(port) }
delete env.DATABASE_URL
const server = spawn(process.execPath, ['.output/server/index.mjs'], { env, stdio: 'ignore' })
process.on('exit', () => server.kill())

for (let attempt = 0; ; attempt += 1) {
  try {
    if ((await fetch(`${origin}/api/showroom`)).ok) break
  } catch {
    if (attempt > 120) throw new Error('운영 빌드 서버가 뜨지 않았습니다. 먼저 pnpm build를 하세요.')
  }
  await new Promise((resolve) => setTimeout(resolve, 250))
}

const login = await fetch(`${origin}/api/auth/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ login: 'operator', password: 'kao-demo-2026' }),
})
const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]
if (!login.ok || !cookie) throw new Error(`로그인하지 못했습니다: ${login.status}`)

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0

async function burst(name, path) {
  const times = []
  let errors = 0
  let next = 0
  const started = performance.now()
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < REQUESTS) {
        next += 1
        const at = performance.now()
        try {
          const response = await fetch(`${origin}${path}`, { headers: { cookie, 'accept-encoding': 'gzip' } })
          await response.arrayBuffer()
          if (!response.ok) errors += 1
        } catch {
          errors += 1
        }
        times.push(performance.now() - at)
      }
    }),
  )
  const seconds = (performance.now() - started) / 1000
  times.sort((a, b) => a - b)
  return {
    이름: name,
    요청: times.length,
    오류: errors,
    초당: Math.round(times.length / seconds),
    p50ms: Math.round(percentile(times, 50)),
    p95ms: Math.round(percentile(times, 95)),
    최대ms: Math.round(times.at(-1) ?? 0),
  }
}

async function streams() {
  const controller = new AbortController()
  let frames = 0
  let opened = 0
  let errors = 0
  const gaps = []
  await Promise.all(
    Array.from({ length: STREAMS }, async () => {
      try {
        const response = await fetch(`${origin}/api/fleet/stream`, { headers: { cookie, accept: 'text/event-stream' }, signal: controller.signal })
        if (!response.ok || !response.body) throw new Error(String(response.status))
        opened += 1
        const decoder = new TextDecoder()
        let last = performance.now()
        setTimeout(() => controller.abort(), SECONDS * 1000)
        for await (const chunk of response.body) {
          const text = decoder.decode(chunk, { stream: true })
          const count = text.split('\n\n').length - 1
          if (count > 0) {
            const now = performance.now()
            gaps.push(now - last)
            last = now
            frames += count
          }
        }
      } catch (error) {
        if (!(error instanceof Error && error.name === 'AbortError')) errors += 1
      }
    }),
  )
  gaps.sort((a, b) => a - b)
  return {
    이름: `실시간 스트림 ${STREAMS}개 × ${SECONDS}초`,
    연결: opened,
    오류: errors,
    받은이벤트: frames,
    스트림당초당: +(frames / Math.max(1, opened) / SECONDS).toFixed(2),
    간격p50ms: Math.round(percentile(gaps, 50)),
    간격p95ms: Math.round(percentile(gaps, 95)),
  }
}

console.log(`부하 측정: 동시 ${CONCURRENCY}, 요청 ${REQUESTS}개씩, ${origin}`)
const results = [
  await burst('GET /api/showroom', '/api/showroom'),
  await burst('GET /api/auth/session', '/api/auth/session'),
  await burst('GET /api/fleet', '/api/fleet'),
  await burst('GET /api/vehicles/kao-0001/history', '/api/vehicles/kao-0001/history?metric=speed&minutes=60'),
]
console.table(results)
console.table([await streams()])
server.kill()
process.exit(0)
