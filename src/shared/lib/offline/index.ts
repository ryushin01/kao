// [파일 설명] 오프라인 지원 묶음의 공개 API. 실제 구현은 offline.ts에 있습니다.
export {
  forgetPrivatePages,
  initOnlineStatus,
  isPrivatePagePath,
  OFFLINE_PAGE_CACHE,
  OFFLINE_PRIVATE_CACHE,
  recallLastFrame,
  registerOfflineSupport,
  rememberLastFrame,
  rememberSignedInUser,
  savePageForOffline,
  useOnline,
} from './offline'
