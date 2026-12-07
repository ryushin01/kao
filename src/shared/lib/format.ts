// [파일 설명] 화면에 보일 숫자·시각을 한국어 형식으로 바꾸는 함수 모음입니다.
// Intl.NumberFormat·Intl.DateTimeFormat은 브라우저(와 Node)에 들어 있는 국제화 API로, 쉼표·소수점·24시간제 같은 지역 규칙을 대신 맞춰 줍니다.
// 포맷터 객체는 만드는 비용이 커서 한 번 만들어 두고 다시 씁니다.
// 소수점 자릿수(precision)마다 포맷터를 하나씩 기억해 두는 저장소
const numberFormats = new Map<number, Intl.NumberFormat>()

/** 숫자를 한국어 형식(천 단위 쉼표)으로, 소수점 precision자리까지 맞춰 돌려줍니다. 예: formatNumber(1234.5, 1) → '1,234.5' */
export function formatNumber(value: number, precision = 0): string {
  // ?? 대신 if로 만든 까닭: 처음 보는 자릿수일 때만 새로 만들고 Map에 넣기 위해서입니다.
  let format = numberFormats.get(precision)
  if (!format) {
    format = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: precision, maximumFractionDigits: precision })
    numberFormats.set(precision, format)
  }
  return format.format(value)
}

// 시계 표시용 포맷터. 서버(UTC)와 브라우저(사용자 시간대)가 같은 글자를 내도록 시간대를 서울로 고정합니다.
// 같은 글자를 내지 않으면 서버가 그린 HTML과 브라우저가 다시 그린 화면이 달라 하이드레이션 경고가 납니다.
const clock = new Intl.DateTimeFormat('ko-KR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  timeZone: 'Asia/Seoul',
})

/** 한국 시간 기준 HH:MM:SS(24시간제). timestamp는 1970년부터 센 밀리초(Date.now()와 같은 단위)입니다. */
export function formatClock(timestamp: number): string {
  return clock.format(timestamp)
}

/** <time datetime="…">에 넣을 ISO 8601 문자열. 화면 낭독기·검색 엔진이 읽는 기계용 시각입니다. */
export function toIsoString(timestamp: number): string {
  return new Date(timestamp).toISOString()
}

/** 0~1 사이 비율을 정수 백분율 글자로. 예: 0.42 → '42%' */
export function formatPercent(ratio: number): string {
  return `${formatNumber(ratio * 100, 0)}%`
}
