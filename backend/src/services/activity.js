// 변경 이력 · 기록(서비스 tx 안에서 호출) · 조회
import { all, run } from '../core/db.js'

const clip = (v) => (typeof v === 'string' && v.length > 60 ? v.slice(0, 60) + '…' : v)
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

// 바뀐 필드만 { field: [전, 후] } · 긴 글은 60자로 자름
export function diffFields(before, after, fields) {
  const out = {}
  for (const f of fields) if (!same(before[f], after[f])) out[f] = [clip(before[f] ?? null), clip(after[f] ?? null)]
  return out
}

export function logActivity({ projectId, taskId = null, userId = null, action, detail = {} }) {
  run('INSERT INTO activity (project_id, task_id, user_id, action, detail, at) VALUES (?,?,?,?,?,?)',
    projectId, taskId, userId, action, JSON.stringify(detail), Date.now())
}

// 최신순 · userName 포함 (MCP 서비스 계정은 users 에 없음)
export function listActivity({ taskId, projectId, limit = 50 }) {
  const [where, key] = taskId ? ['a.task_id = ?', taskId] : ['a.project_id = ?', projectId]
  return all(`SELECT a.*, COALESCE(u.name, CASE a.user_id WHEN 'mcp' THEN 'MCP 서버' END) AS user_name
              FROM activity a LEFT JOIN users u ON u.id = a.user_id WHERE ${where} ORDER BY a.id DESC LIMIT ?`, key, limit)
    .map((r) => ({ id: r.id, projectId: r.project_id, taskId: r.task_id, userId: r.user_id, userName: r.user_name ?? null, action: r.action, detail: JSON.parse(r.detail), at: r.at }))
}
