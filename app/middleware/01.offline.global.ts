// [파일 설명] Nuxt 라우트 미들웨어(화면을 옮기기 전에 도는 함수). 파일 이름 끝의 .global은 모든 화면에 적용한다는 뜻이고,
// 앞의 01은 이름순으로 도는 Nuxt 규칙을 이용해 화면 접근 규칙(auth.global)보다 먼저 돌게 합니다.
// 오프라인이면 세션을 묻지 않고 저장한 화면을 엽니다. 실제 코드는 src/app/routes/offline-guard.ts에 있습니다.
export { default } from '@app/routes/offline-guard'
