// 인증 · 권한 미들웨어
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { config } from './config.js'
import { all, get } from './db.js'

export const ROLE_RANK = { viewer: 0, member: 1, manager: 2, admin: 3 }
const revoked = new Set()          // 로그아웃한 토큰 (jti) · 서버 재시작 시 초기화

export class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code }
}

export function loadUser(id) {
  const u = get('SELECT id, login_id, name, email, role, must_change_password FROM users WHERE id = ?', id)
  if (!u) return null
  return {
    id: u.id, loginId: u.login_id, name: u.name, email: u.email, role: u.role, mustChangePassword: !!u.must_change_password,
    projects: all('SELECT project_id FROM user_project_access WHERE user_id = ? ORDER BY project_id', id).map((r) => r.project_id),
  }
}

export function signToken(user) {
  const tv = get('SELECT token_version AS v FROM users WHERE id = ?', user.id)?.v ?? 0
  return jwt.sign({ sub: user.id, role: user.role, tv, jti: crypto.randomUUID() }, config.jwtSecret, { expiresIn: config.jwtExpiresIn })
}

// MCP 서버 서비스 계정 · Task를 만들면 created_by = agent
const SERVICE_USER = { id: 'mcp', loginId: 'mcp', name: 'MCP 서버', email: '', role: 'admin', projects: [], service: true }
// 마지막 MCP 호출 시각 · MCP 연결 화면에 표시 (메모리 · 서버를 다시 켜면 비워짐)
export const mcpSeen = { at: null }

// 임시 비밀번호 상태에서 허용하는 경로 (나머지는 403)
const PW_CHANGE_ALLOWED = new Set(['/api/auth/me', '/api/auth/password', '/api/auth/logout'])

export function requireAuth(req, _res, next) {
  const h = req.get('authorization') || ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : null
  if (!token) throw new HttpError(401, '로그인이 필요합니다', 'UNAUTHORIZED')

  if (config.mcpToken && token.length === config.mcpToken.length &&
      crypto.timingSafeEqual(Buffer.from(token), Buffer.from(config.mcpToken))) {
    req.user = SERVICE_USER
    mcpSeen.at = Date.now()
    return next()
  }

  let payload
  try { payload = jwt.verify(token, config.jwtSecret) } catch { throw new HttpError(401, '로그인이 만료되었습니다', 'TOKEN_EXPIRED') }
  if (revoked.has(payload.jti)) throw new HttpError(401, '로그아웃된 토큰입니다', 'TOKEN_REVOKED')
  const tv = get('SELECT token_version AS v FROM users WHERE id = ?', payload.sub)?.v
  if (tv !== undefined && (payload.tv ?? 0) !== tv) throw new HttpError(401, '비밀번호가 바뀌어 다시 로그인해야 합니다', 'TOKEN_REVOKED')
  const user = loadUser(payload.sub)
  if (!user) throw new HttpError(401, '사용자를 찾을 수 없습니다', 'UNAUTHORIZED')
  if (user.mustChangePassword && !PW_CHANGE_ALLOWED.has(req.baseUrl + req.path)) {
    throw new HttpError(403, '임시 비밀번호입니다 · 비밀번호를 먼저 바꿔 주세요', 'PASSWORD_CHANGE_REQUIRED')
  }
  req.user = user
  req.tokenPayload = payload
  next()
}

export const revoke = (payload) => payload?.jti && revoked.add(payload.jti)

// 최소 역할 · requireRole('manager') = 매니저 · 관리자
export const requireRole = (role) => (req, _res, next) => {
  if (ROLE_RANK[req.user.role] < ROLE_RANK[role]) throw new HttpError(403, '권한이 없습니다', 'FORBIDDEN')
  next()
}

export const canAccessProject = (user, projectId) => user.role === 'admin' || user.projects.includes(projectId)

export function assertProjectAccess(user, projectId) {
  if (!get('SELECT 1 FROM projects WHERE id = ?', projectId)) throw new HttpError(404, '프로젝트를 찾을 수 없습니다', 'NOT_FOUND')
  if (!canAccessProject(user, projectId)) throw new HttpError(403, '이 프로젝트에 접근 권한이 없습니다', 'FORBIDDEN')
}

// 사용자가 볼 수 있는 프로젝트 id 목록 (null = 전체)
export const visibleProjectIds = (user) => (user.role === 'admin' ? null : user.projects)
