// 새 비밀번호 규칙 · NIST SP 800-63B rev4 · OWASP ASVS (길이 우선 · 조합 규칙 없음 · 흔한/추측 쉬운 비밀번호 차단)
export const MIN_LENGTH = 15        // 비밀번호 하나로만 로그인하므로 15자 (NIST rev4)
export const MAX_BYTES = 72         // bcrypt 는 72바이트 뒤를 버림 → 넘으면 거절 (한글은 1자 3바이트)

// shortcut: 짧은 내장 목록만 봄, 운영에서 더 막으려면 유출 비밀번호 목록(HIBP Pwned Passwords) 연동
const COMMON = ['password', 'passw0rd', 'qwerty', 'asdf', 'zxcv', 'admin', 'letmein', 'welcome', 'iloveyou', 'abc123', '1q2w3e4r', '12345', '54321', '00000', '11111', '비밀번호']

// → 문제 문구 (없으면 null) · 아이디 · 이름 · 이메일이 들어간 비밀번호도 막음
export function passwordProblem(next, { current = '', loginId = '', name = '', email = '' } = {}) {
  if (typeof next !== 'string' || [...next].length < MIN_LENGTH) return `새 비밀번호는 ${MIN_LENGTH}자 이상이어야 합니다 (띄어쓰기를 넣은 문장도 됩니다)`
  if (Buffer.byteLength(next, 'utf8') > MAX_BYTES) return '새 비밀번호가 너무 깁니다 (영문 72자 · 한글 24자 이내)'
  if (next === current) return '새 비밀번호가 현재 비밀번호와 같습니다'
  const low = next.toLowerCase()
  if (new Set(low).size < 5) return '같은 글자를 반복한 비밀번호는 쓸 수 없습니다'
  const mine = [loginId, name, email.split('@')[0]].filter((w) => w && w.length >= 3)
  if (mine.some((w) => low.includes(w.toLowerCase()))) return '아이디 · 이름 · 이메일이 들어간 비밀번호는 쓸 수 없습니다'
  if (COMMON.some((w) => low.includes(w))) return '흔하게 쓰이는 단어나 숫자 배열이 들어 있습니다 · 다른 문장으로 정해 주세요'
  return null
}
