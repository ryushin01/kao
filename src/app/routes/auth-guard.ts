// [파일 설명] 화면 접근 규칙(라우트 미들웨어). 서버 렌더링과 브라우저 이동 모두에서 화면을 그리기 전에 돕니다.
// - /login: 이미 로그인했으면 역할별 첫 화면으로
// - /fleet: 관제 요원만. 회원은 자기 탈것으로
// - /fleet/:id: 관제 요원이나 그 탈것의 회원만
// 화면에서 막는 것은 편의일 뿐이고, 진짜 권한 검사는 서버 API(requireUser)가 다시 합니다.
import { defineNuxtRouteMiddleware, navigateTo } from '#imports'
import { homePathFor, useSession } from '@entities/session'

// to: 가려는 화면. undefined를 돌려주면 그대로 가고, navigateTo를 돌려주면 다른 곳으로 보냅니다.
export default defineNuxtRouteMiddleware(async (to) => {
  const isLogin = to.path === '/login'
  // 공개 화면(소개 등)은 세션 조회 결과와 상관없이 엽니다.
  if (!isLogin && !to.path.startsWith('/fleet')) return undefined

  // 세션을 한 번만 묻고(ensure) 사람만 꺼냅니다. 묻지 못하면(네트워크 오류) 로그인하지 않은 것으로 봅니다.
  const session = useSession()
  const user = await session
    .ensure()
    .then((value) => value.user)
    .catch(() => null)

  // 로그인 화면: 이미 로그인했으면 첫 화면으로
  if (isLogin) return user ? navigateTo(homePathFor(user)) : undefined
  // 로그인이 필요한 화면인데 로그인하지 않았으면, 로그인 뒤 돌아오도록 지금 주소를 redirect에 담아 보냅니다.
  if (!user) return navigateTo({ path: '/login', query: { redirect: to.fullPath } })

  // /fleet/:id의 id(없으면 /fleet)
  const vehicleId = typeof to.params.id === 'string' ? to.params.id : null
  // 관제 센터는 관제 요원만
  if (!vehicleId) return user.role === 'operator' ? undefined : navigateTo(homePathFor(user))
  // 남의 탈것을 연 회원은 자기 탈것으로 보냅니다. 없는 탈것은 관제 요원에게 화면이 404를 보여 줍니다.
  if (user.role === 'member' && !user.vehicleIds.includes(vehicleId)) return navigateTo(homePathFor(user))
  return undefined
})
