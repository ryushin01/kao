// size-limit이 잴 파일 묶음을 운영 빌드(.output)에서 찾아 .cache/size-entries.json에 적습니다(pnpm check size가 먼저 부름).
// - 첫 화면: 운영 빌드 서버를 띄워 소개 화면(/) HTML이 받는 스크립트·modulepreload·CSS
// - 3D 지도(three.js)·ECharts·Rive·TensorFlow.js: 빌드 조각 이름에 해시만 있어 내용으로 찾습니다
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const PUBLIC = '.output/public'
const NUXT = join(PUBLIC, '_nuxt')

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })

async function firstScreen() {
  const port = await freePort()
  const server = spawn(process.execPath, ['.output/server/index.mjs'], {
    env: { ...process.env, PORT: String(port), NITRO_PORT: String(port) },
    stdio: 'ignore',
  })
  try {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      try {
        const response = await fetch(`http://localhost:${port}/`)
        if (response.ok) return await response.text()
      } catch {
        // 아직 뜨지 않음
      }
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
    throw new Error('운영 빌드 서버가 뜨지 않았습니다. 먼저 pnpm build를 하세요.')
  } finally {
    server.kill()
  }
}

const html = await firstScreen()
// rel="prefetch"는 브라우저가 쉬는 동안 다음 화면용으로 받는 것이라 첫 화면에서 뺍니다(Nuxt 4.7부터 소개 화면 그래프의 ECharts 조각이 prefetch로 붙음).
const tags = [...html.matchAll(/<(?:script|link)\b[^>]*>/g)].map((match) => match[0]).filter((tag) => !/\brel="prefetch"/.test(tag))
const linked = tags.flatMap((tag) => [...tag.matchAll(/(?:src|href)="(\/_nuxt\/[^"?#]+\.(?:js|css))"/g)].map((match) => join(PUBLIC, match[1])))
const scripts = readdirSync(NUXT).filter((name) => name.endsWith('.js'))
const containing = (...needles) =>
  scripts
    .filter((name) => {
      const text = readFileSync(join(NUXT, name), 'utf8')
      return needles.every((needle) => text.includes(needle))
    })
    .map((name) => join(NUXT, name))

const entries = {
  first: [...new Set(linked)],
  three: containing('WebGLRenderer'),
  echarts: containing('ECharts'),
  rive: containing('RiveFile'),
  // TensorFlow.js(core·layers·cpu 백엔드)는 여러 조각으로 나뉘어 'tfjs' 표식이 있는 조각을 모두 잽니다.
  tfjs: containing('tfjs'),
}
for (const [name, files] of Object.entries(entries)) if (files.length === 0) throw new Error(`${name} 묶음의 파일을 찾지 못했습니다.`)
mkdirSync('.cache', { recursive: true })
writeFileSync('.cache/size-entries.json', `${JSON.stringify(entries, null, 2)}\n`)
for (const [name, files] of Object.entries(entries)) console.log(`${name}: ${files.length}개 파일`)
