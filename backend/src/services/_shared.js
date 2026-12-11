// services 공용 · 상수 · DB 행 변환 · 입력 검사 헬퍼
import { all, get } from '../core/db.js'
import { HttpError } from '../core/auth.js'

export const TASK_STATUS = ['todo', 'doing', 'review', 'done', 'hold']   // hold = 보류 (v1.1 로 미룸 · 예측 · 지연 · 진행률에서 빠짐)
export const PROJECT_STATUS = ['대기', '진행', '검토', '완료']
export const ROLES = ['admin', 'manager', 'member', 'viewer']

// ---------------------------------------------------------------- 변환 (DB 행 → API 응답)
// deps = 이 Task 의 선행 Task id 목록 (listTasks · getTask 가 한 번에 조회해서 넘김)
export const toTask = (r, deps = []) => r && ({
  id: r.id, projectId: r.project_id, title: r.title, description: r.description, status: r.status,
  assignee: r.assignee, start: r.start, duration: r.duration, progress: r.progress,
  createdBy: r.created_by, isNew: !!r.is_new, createdAt: r.created_at, progressUpdatedAt: r.progress_updated_at ?? r.created_at,
  baselineStart: r.baseline_start ?? null, baselineDuration: r.baseline_duration ?? null,
  completedAt: r.completed_at ?? null, startedAt: r.started_at ?? null, blocker: r.blocker ?? null, blockerAt: r.blocker_at ?? null,
  dependsOn: deps,
})

export function toProject(r) {
  if (!r) return r
  // 보류 Task 는 진행률 분모에서 빠짐 (미룬 일이 남아 있다고 진행률이 깎이지 않게) · taskCount 는 전체
  const s = get(`SELECT COUNT(*) AS total, COALESCE(SUM(status != 'hold'), 0) AS n, COALESCE(SUM(CASE WHEN status = 'done' THEN 1 WHEN status = 'hold' THEN 0 ELSE progress END), 0) AS sum
                 FROM tasks WHERE project_id = ?`, r.id)
  return {
    id: r.id, name: r.name, description: r.description, color: r.color, status: r.status, startDate: r.start_date,
    targetDate: r.target_date ?? null, baselineAt: r.baseline_at ?? null,
    members: all('SELECT user_id FROM project_members WHERE project_id = ? ORDER BY user_id', r.id).map((m) => m.user_id),
    progress: s.n ? Math.round((s.sum / s.n) * 1000) / 1000 : 0,
    taskCount: s.total,
  }
}

export const inList = (ids) => ids.map(() => '?').join(',') || "''"

// ---------------------------------------------------------------- 입력 검사
export function pick(body, fields) {
  const out = {}
  for (const f of fields) if (body?.[f] !== undefined) out[f] = body[f]
  return out
}
// field = 틀린 입력 이름 (400 응답에 field 로 나감) · 안 주면 메시지 첫 단어가 영문 식별자일 때 그것 (예: 'status 는 …' → status)
export function check(cond, message, field = /^([A-Za-z][\w.[\]]*) /.exec(message)?.[1]) {
  if (!cond) throw Object.assign(new HttpError(400, message, 'INVALID_INPUT'), field && { field })
}
export const isColor = (v) => /^#[0-9A-Fa-f]{6}$/.test(v)
export const isInt = (v) => Number.isInteger(v) && v >= 0
export const isText = (v) => v === undefined || (typeof v === 'string' && v.length <= 5000)
export const isIdList = (v) => Array.isArray(v) && v.length <= 200 && v.every((m) => typeof m === 'string')

export const MAX_DAYS = 3650   // 10년 · 날짜 계산이 범위를 넘지 않게
