## 요약

<!-- 무엇을 왜 바꿨는지 1~3줄 -->

## 변경 내용

-

## 화면 변경 (UI를 바꿨을 때)

<!-- 전후 스크린샷 -->

## 확인

- [ ] `pnpm check` 통과(static → unit → build → size → e2e → lighthouse, Linux면 visual)
- [ ] 버그 수정이면 고치기 전에 실패하는 테스트를 함께 넣었습니다
- [ ] 버전을 올렸다면 `package.json`의 `version`, README 버전 배지, `CHANGELOG.md`를 맞췄습니다
- [ ] 서버 API를 바꿨다면 `docs/API.md`(실차 수신 API는 `docs/integration.md`)를 고쳤습니다
- [ ] 비밀값을 `NUXT_PUBLIC_*`에 넣거나 `.env*`를 커밋하지 않았고, 화면에 외부 요청(CDN·원격 지도·외부 API)을 새로 넣지 않았습니다
- [ ] 접근성: 네이티브 요소 우선, 키보드 조작·초점 표시, 조작 크기 24×24px 이상
