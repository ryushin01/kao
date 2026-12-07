// [파일 설명] POST /api/auth/login — 로그인. Nitro(Nuxt의 서버 엔진)는 server/api 아래 파일 경로를 그대로 API 주소로 씁니다.
// 파일 이름의 .post는 POST 요청만 받는다는 뜻입니다. defineEventHandler는 요청(event)을 받아 응답(돌려준 객체 → JSON)을 만드는 h3 함수입니다.
import { createError, defineEventHandler, readBody, setResponseHeader } from 'h3'
import { LOGIN_WINDOW_MS, loginAttemptKeys, loginLimits } from '../../utils/login-guard'
import { DUMMY_PASSWORD_HASH, verifyPassword } from '../../utils/password'
import { assertSameOrigin, clientAddress, startSession, toSessionUser } from '../../utils/session'
import { useStore } from '../../utils/store'

/**
 * 비밀번호를 확인하기 전에 시도를 먼저 세고(동시에 몰려도 제한을 넘지 않게), 넘으면 확인하지 않고 막습니다
 * (login-guard.ts). 없는 아이디도 같은 비용으로 해시를 확인해 응답 시간으로 계정이 있는지 알 수 없게 합니다(타이밍 공격 방지).
 */
export default defineEventHandler(async (event) => {
  // 다른 사이트에서 보낸 요청이면 막습니다(CSRF 방어).
  assertSameOrigin(event)
  // 본문은 믿지 않고 unknown으로 받아 문자열인지 하나씩 확인합니다.
  const body = await readBody<{ login?: unknown; password?: unknown }>(event)
  const login = typeof body?.login === 'string' ? body.login.trim() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!login || !password) throw createError({ statusCode: 400, message: '아이디와 비밀번호를 모두 입력해 주세요.' })

  const store = useStore()
  const now = Date.now()
  const keys = loginAttemptKeys(login, clientAddress(event))
  // 아이디+주소, 주소 두 열쇠의 시도 수를 하나씩 올리고 올린 뒤의 수를 받습니다.
  const attempts = await store.reserveLoginAttempt([keys.account, keys.address], now, LOGIN_WINDOW_MS)
  const over = loginLimits(attempts, keys)
  if (over.account || over.address) {
    // 비밀번호를 확인하지 않고 막은 시도라, 제한을 넘지 않은 쪽의 수에서는 되돌립니다(같은 주소의 다른 사람을 막지 않게).
    await Promise.all([
      over.account ? null : store.releaseLoginAttempt(keys.account, attempts[keys.account]!.windowStart),
      over.address ? null : store.releaseLoginAttempt(keys.address, attempts[keys.address]!.windowStart),
    ])
    // 429 Too Many Requests와 다시 시도할 수 있는 시간(초)
    setResponseHeader(event, 'retry-after', LOGIN_WINDOW_MS / 1000)
    throw createError({
      statusCode: 429,
      message: '로그인에 여러 번 실패해 잠시 막았습니다. 15분 안에 다시 시도할 수 있습니다. 아래 데모 계정을 확인해 주세요.',
    })
  }

  const user = await store.findUserByLogin(login)
  // 없는 아이디면 가짜 해시로 확인해 걸리는 시간을 같게 합니다.
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH)
  if (!user || !valid) {
    // 먼저 센 시도가 그대로 실패로 남습니다.
    throw createError({ statusCode: 401, message: '아이디 또는 비밀번호가 맞지 않습니다. 아래 데모 계정을 확인해 주세요.' })
  }
  // 성공: 이 아이디의 시도 수를 비우고 주소의 이번 시도도 되돌린 뒤 세션을 엽니다.
  await Promise.all([store.resetLoginAttempts(keys.account), store.releaseLoginAttempt(keys.address, attempts[keys.address]!.windowStart)])
  await startSession(event, user.id, now)
  return { user: toSessionUser(user) }
})
