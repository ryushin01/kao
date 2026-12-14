// [파일 설명] 표 데이터를 CSV 파일로 내려받기. 서버 없이 브라우저 안에서 파일을 만들어 오프라인·공개 데모에서도 됩니다.

/** CSV 한 칸에 들어갈 값 */
export type CsvCell = string | number

/** 머리글과 행들을 CSV 글자로 만듭니다(RFC 4180: 줄 끝은 CRLF, 따옴표·쉼표·줄바꿈이 든 칸은 따옴표로 감쌈). */
export function toCsv(header: string[], rows: CsvCell[][]): string {
  const cell = (value: CsvCell): string => {
    let text = String(value)
    // 글자 칸이 =, +, -, @로 시작하면 엑셀이 수식으로 실행할 수 있어 작은따옴표를 앞에 붙입니다(CSV 수식 주입 방지). 숫자 칸의 음수는 그대로 둡니다.
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
  }
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
}

/** CSV를 파일로 내려받게 합니다. */
export function downloadCsv(filename: string, header: string[], rows: CsvCell[][]): void {
  // 맨 앞의 BOM(U+FEFF)이 있어야 엑셀이 UTF-8로 읽어 한글이 깨지지 않습니다.
  const blob = new Blob(['\uFEFF', toCsv(header, rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  // 화면에 붙이지 않은 <a download>를 눌러 저장 창을 엽니다(같은 출처의 blob 주소라 CSP에 걸리지 않음).
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  // 내려받기가 시작된 뒤 주소를 풀어 메모리를 돌려줍니다(바로 풀면 일부 브라우저에서 내려받기가 끊김).
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
