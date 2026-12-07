// [파일 설명] 한글 글꼴의 "나머지 글자 조각" CSS를 늦게 붙이는 도구입니다.
// 첫 화면에는 화면에 실제로 나오는 글자만 담은 작은 글꼴(kao-sans.css)을 쓰고, 사용자가 입력하는 글자처럼 그 밖의 글자는
// 조각 파일 수백 개로 나눠 두었습니다(scripts/build-fonts.mjs). 그 조각들을 가리키는 @font-face 목록을 나중에 붙입니다.
// 페이지를 다 받은 뒤 기다리는 시간(ms). 첫 화면 그리기와 겹치지 않게 합니다.
const DELAY_MS = 1000
// 한가할 때를 최대 이만큼만 기다립니다.
const IDLE_TIMEOUT_MS = 2000

/**
 * href의 CSS를 페이지를 다 받고 한가할 때 붙이고, 취소 함수를 돌려줍니다.
 * @font-face의 unicode-range 덕분에 브라우저는 그 글자를 실제로 쓸 때만 해당 조각 파일을 받습니다.
 */
export function attachFonts(href: string): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let idle: number | undefined
  let link: HTMLLinkElement | undefined
  // load 리스너를 뗄 때 쓸 컨트롤러
  const listeners = new AbortController()
  // <link rel="stylesheet">를 만들어 head에 붙입니다.
  const attach = () => {
    link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    // media="print"로 걸면 브라우저가 '지금 화면에는 필요 없음'으로 보고 가장 낮은 우선순위로 받으며, 그동안 화면 그리기를 막지 않습니다.
    link.media = 'print'
    // 다 받으면 media를 all로 바꿔 화면에 적용합니다.
    link.onload = () => {
      if (link) link.media = 'all'
    }
    document.head.append(link)
  }
  // load 뒤 1초 기다렸다가, 한가할 때 붙입니다.
  const schedule = () => {
    timer = setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(attach, { timeout: IDLE_TIMEOUT_MS })
      else attach()
    }, DELAY_MS)
  }
  // 이미 load가 끝났으면 바로 예약합니다.
  if (document.readyState === 'complete') schedule()
  else window.addEventListener('load', schedule, { once: true, signal: listeners.signal })
  // 취소: 예약을 모두 지우고, 이미 붙인 link도 뗍니다(테스트·화면 정리용).
  return () => {
    clearTimeout(timer)
    listeners.abort()
    if (idle !== undefined) window.cancelIdleCallback(idle)
    link?.remove()
  }
}
