// 4-1. 인증
import { Router } from 'express'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { get, run } from '../core/db.js'
import { HttpError, loadUser, requireAuth, revoke, signToken } from '../core/auth.js'
import { check } from '../services/index.js'
import { passwordProblem } from '../core/password.js'

const r = Router()

// 로그인 실패 제한 (계정별 5회 · IP별 30회 → 15분 잠금 · 비밀번호 변경 때 현재 비밀번호 틀림도 계정별 5회 · IP 는 사무실 NAT 공유를 감안해 넉넉히) · shortcut: 메모리 기반이라 서버 여러 대면 공유 안 됨, 확장 시 Redis
const MAX_FAILS = { id: 5, ip: 30, pw: 5 }, LOCK_MS = 15 * 60_000, MAX_KEYS = 10_000
const fails = new Map()   // key → { n, until, at }
const lockLeft = (key) => Math.max(0, (fails.get(key)?.until || 0) - Date.now())
function addFail(key) {
  const now = Date.now()
  let f = fails.get(key)
  if (!f || (f.until && f.until <= now)) f = { n: 0, until: 0 }
  f.n++; f.at = now
  if (f.n >= MAX_FAILS[key.slice(0, key.indexOf(':'))]) f.until = now + LOCK_MS
  fails.delete(key); fails.set(key, f)                        // 맨 뒤로 → 가장 오래된 항목이 맨 앞
  if (fails.size > MAX_KEYS) fails.delete(fails.keys().next().value)
}
setInterval(() => {
  const now = Date.now()
  for (const [k, f] of fails) if ((f.until || f.at + LOCK_MS) <= now) fails.delete(k)
}, 60_000).unref()

// 없는 계정도 같은 비용의 bcrypt 비교 → 응답 시간으로 계정 존재를 알 수 없게
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10)

// POST /auth/login · 로그인 · 토큰 발급
r.post('/login', async (req, res) => {
  const { loginId, password } = req.body || {}
  check(typeof loginId === 'string' && loginId && typeof password === 'string' && password, 'loginId · password 는 필수입니다')
  const keys = [`id:${loginId}`, `ip:${req.ip}`]
  const left = Math.max(...keys.map(lockLeft))
  if (left) {
    res.set('Retry-After', String(Math.ceil(left / 1000)))
    throw new HttpError(429, `로그인 시도가 너무 많습니다 · ${Math.ceil(left / 60_000)}분 뒤 다시 시도하세요`, 'TOO_MANY_ATTEMPTS')
  }
  const row = get('SELECT id, password_hash FROM users WHERE login_id = ?', loginId)
  const ok = await bcrypt.compare(password, row?.password_hash || DUMMY_HASH)
  if (!row || !ok) {
    keys.forEach(addFail)
    throw new HttpError(401, '아이디 또는 비밀번호가 맞지 않습니다', 'INVALID_CREDENTIALS')
  }
  fails.delete(keys[0])
  const user = loadUser(row.id)
  res.json({ token: signToken(user), user })
})

// GET /auth/me · 내 정보
r.get('/me', requireAuth, (req, res) => res.json(req.user))

// POST /auth/logout · 로그아웃
r.post('/logout', requireAuth, (req, res) => {
  revoke(req.tokenPayload)
  res.status(204).end()
})

// POST /auth/password · 비밀번호 변경 · 이 계정의 기존 토큰은 모두 폐기 (다시 로그인)
r.post('/password', requireAuth, async (req, res) => {
  const { current, next } = req.body || {}
  check(typeof current === 'string' && current && typeof next === 'string', 'current · next 는 필수입니다')
  const problem = passwordProblem(next, { current, ...req.user })
  if (problem) throw new HttpError(400, problem, 'WEAK_PASSWORD')
  const row = get('SELECT password_hash FROM users WHERE id = ?', req.user.id)
  if (!row) throw new HttpError(400, 'MCP 서비스 계정은 비밀번호가 없습니다', 'BAD_REQUEST')
  // 현재 비밀번호 확인 = 열려 있던 세션을 남이 써서 비밀번호를 바꾸는 것을 막음 (OWASP ASVS 2.1.6) · 틀림 5회면 15분 잠금
  const key = `pw:${req.user.id}`
  if (lockLeft(key)) throw new HttpError(429, `현재 비밀번호를 여러 번 틀렸습니다 · ${Math.ceil(lockLeft(key) / 60_000)}분 뒤 다시 시도하세요`, 'TOO_MANY_ATTEMPTS')
  if (!(await bcrypt.compare(current, row.password_hash))) { addFail(key); throw new HttpError(401, '현재 비밀번호가 맞지 않습니다', 'INVALID_CREDENTIALS') }
  fails.delete(key)
  const hash = await bcrypt.hash(next, 10)
  // token_version + 1 → 이 계정의 기존 토큰은 모두 무효 (core/auth.js)
  run('UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = ?, token_version = token_version + 1 WHERE id = ?', hash, Date.now(), req.user.id)
  res.status(204).end()
})

export default r
