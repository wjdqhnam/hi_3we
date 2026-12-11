// Task 조회 · 생성 · 수정 · 선후 관계
import { all, get, newId, run, tx } from '../core/db.js'
import { canAccessProject, HttpError, loadUser } from '../core/auth.js'
import { check, inList, isInt, isText, MAX_DAYS, pick, TASK_STATUS, toTask } from './_shared.js'
import { addDays } from '../domain/schedule.js'
import { diffFields, logActivity } from './activity.js'

// 이력에 남길 Task 필드 · start 는 일수 대신 날짜로
const LOG_FIELDS = ['title', 'description', 'status', 'assignee', 'start', 'duration', 'progress', 'blocker', 'dependsOn']
const forLog = (t) => ({ ...t, start: addDays(get('SELECT start_date FROM projects WHERE id = ?', t.projectId).start_date, t.start) })

export function listTasks({ projectIds = null, projectId, status, sort, limit, isNew } = {}) {
  const where = [], params = []
  if (projectIds !== null) { where.push(`project_id IN (${inList(projectIds)})`); params.push(...projectIds) }
  if (projectId) { where.push('project_id = ?'); params.push(projectId) }
  if (status) { where.push('status = ?'); params.push(status) }
  if (isNew !== undefined) { where.push('is_new = ?'); params.push(isNew ? 1 : 0) }
  let sql = 'SELECT * FROM tasks' + (where.length ? ' WHERE ' + where.join(' AND ') : '')
  sql += sort === 'recent' ? ' ORDER BY created_at DESC' : ' ORDER BY start, created_at'
  if (limit) { sql += ' LIMIT ?'; params.push(limit) }
  const rows = all(sql, ...params)
  const deps = depsOf(rows.map((r) => r.id))
  return rows.map((r) => toTask(r, deps.get(r.id)))
}

// Task 여러 개의 선행 목록을 쿼리 한 번으로 · Map(taskId → [dependsOn])
function depsOf(ids) {
  const m = new Map(ids.map((id) => [id, []]))
  if (ids.length) for (const d of all(`SELECT task_id, depends_on FROM task_deps WHERE task_id IN (${inList(ids)}) ORDER BY depends_on`, ...ids)) m.get(d.task_id).push(d.depends_on)
  return m
}
export const getTask = (id) => toTask(get('SELECT * FROM tasks WHERE id = ?', id), depsOf([id]).get(id))

// current = 지금 담당자 · 그대로 다시 보내면 검사하지 않음 (권한을 잃은 담당자가 남아 있어도 다른 수정은 되게)
function checkTaskFields(t, projectId, current) {
  check(t.title === undefined || (typeof t.title === 'string' && t.title.length <= 200), 'title 은 200자 이하입니다')
  check(t.status === undefined || TASK_STATUS.includes(t.status), `status 는 ${TASK_STATUS.join(' · ')} 중 하나입니다`)
  check(t.start === undefined || (isInt(t.start) && t.start <= MAX_DAYS), `start 는 0~${MAX_DAYS} 정수입니다`)
  check(t.duration === undefined || (isInt(t.duration) && t.duration > 0 && t.duration <= MAX_DAYS), `duration 은 1~${MAX_DAYS} 정수입니다`)
  check(t.progress === undefined || (typeof t.progress === 'number' && t.progress >= 0 && t.progress <= 1), 'progress 는 0~1 입니다')
  check(isText(t.description), 'description 은 5000자 이하 문자열입니다')
  check(t.assignee === undefined || t.assignee === null || typeof t.assignee === 'string', 'assignee 는 사용자 id 또는 null 입니다')
  if (t.assignee === undefined || t.assignee === null || t.assignee === current) return
  // 담당자 = 그 프로젝트에 접근할 수 있는 사람(admin 은 전체) · 뷰어 제외
  const u = loadUser(t.assignee)
  check(u, `assignee: 없는 사용자입니다 (${t.assignee})`, 'assignee')
  check(u.role !== 'viewer', 'assignee: 뷰어는 담당자가 될 수 없습니다', 'assignee')
  check(!projectId || canAccessProject(u, projectId), `assignee: ${u.name} 님은 이 프로젝트에 접근 권한이 없어 담당자가 될 수 없습니다`, 'assignee')
}

export function createTask(input, { byAgent = false, userId = null } = {}) {
  check(typeof input.projectId === 'string' && input.projectId, 'projectId 는 필수입니다')
  check(typeof input.title === 'string' && input.title.trim(), 'title 은 필수입니다')
  if (!get('SELECT 1 FROM projects WHERE id = ?', input.projectId)) throw new HttpError(404, '프로젝트를 찾을 수 없습니다', 'NOT_FOUND')
  checkTaskFields(input, input.projectId)
  const id = newId('t')
  const status = input.status || 'todo'
  tx(() => {
  run(`INSERT INTO tasks (id, project_id, title, description, status, assignee, start, duration, progress, created_by, is_new, created_at, progress_updated_at, completed_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, input.projectId, input.title.trim(), input.description || '', status, input.assignee ?? null,
    input.start ?? 0, input.duration ?? 3, status === 'done' ? 1 : input.progress ?? 0,
    byAgent ? 'agent' : 'user', byAgent ? 1 : 0, Date.now(), Date.now(), status === 'done' ? Date.now() : null)
  if (input.dependsOn !== undefined) setDeps(id, input.projectId, input.dependsOn)
  markStarted(id)
  const t = forLog(getTask(id))
  logActivity({ projectId: t.projectId, taskId: id, userId, action: 'task.create', detail: { title: t.title, status: t.status, assignee: t.assignee, start: t.start, duration: t.duration } })
  })
  return getTask(id)
}

// userId = 바꾼 사람 (이력용 · 없으면 null)
export function updateTask(id, input, userId = null) {
  const row = get('SELECT project_id, assignee, progress, status FROM tasks WHERE id = ?', id)
  if (!row) throw new HttpError(404, 'Task를 찾을 수 없습니다', 'NOT_FOUND')
  const p = pick(input, ['title', 'description', 'status', 'assignee', 'start', 'duration', 'progress', 'isNew'])
  check(input.blocker === undefined || input.blocker === null || (typeof input.blocker === 'string' && input.blocker.length <= 500), 'blocker 는 500자 이하 문자열 또는 null 입니다')
  check(p.title === undefined || (typeof p.title === 'string' && p.title.trim()), 'title 은 비울 수 없습니다')
  checkTaskFields(p, row.project_id, row.assignee)
  if (p.status === 'done') p.progress = 1
  const cols = { title: 'title', description: 'description', status: 'status', assignee: 'assignee', start: 'start', duration: 'duration', progress: 'progress', isNew: 'is_new' }
  tx(() => {
    const before = forLog(getTask(id))
    for (const [k, c] of Object.entries(cols)) {
      if (p[k] !== undefined) run(`UPDATE tasks SET ${c} = ? WHERE id = ?`, k === 'isNew' ? (p[k] ? 1 : 0) : p[k], id)
    }
    // 진행률이 바뀌거나 진행 중으로 막 옮겼을 때부터 정체 일수를 다시 셈
    if ((p.progress !== undefined && p.progress !== row.progress) || (p.status === 'doing' && row.status !== 'doing')) run('UPDATE tasks SET progress_updated_at = ? WHERE id = ?', Date.now(), id)
    if (input.dependsOn !== undefined) setDeps(id, row.project_id, input.dependsOn)
    markStarted(id)
    if (input.blocker !== undefined) { const b = input.blocker?.trim() || null; run('UPDATE tasks SET blocker = ?, blocker_at = ? WHERE id = ?', b, b && Date.now(), id) }
    // 완료 시각은 완료로 바꾼 순간 · 다시 열면 지움 · 완료하면 막힘 메모도 끝
    if (p.status === 'done' && row.status !== 'done') run('UPDATE tasks SET completed_at = ?, blocker = NULL, blocker_at = NULL WHERE id = ?', Date.now(), id)
    if (p.status && p.status !== 'done' && row.status === 'done') run('UPDATE tasks SET completed_at = NULL WHERE id = ?', id)
    const detail = diffFields(before, forLog(getTask(id)), LOG_FIELDS)
    if (Object.keys(detail).length) logActivity({ projectId: row.project_id, taskId: id, userId, action: 'task.update', detail })
  })
  return getTask(id)
}

// 실제 착수 시각 · 처음 진행 중 · 검토가 되거나 진행률이 0 → 양수가 된 순간 한 번만 (todo 로 돌려도 안 지움 · 바로 완료는 착수로 안 셈)
const markStarted = (id) => run("UPDATE tasks SET started_at = ? WHERE id = ? AND started_at IS NULL AND (status IN ('doing','review') OR (progress > 0 AND status NOT IN ('done','hold')))", Date.now(), id)

export function deleteTask(id, userId = null) {
  const t = getTask(id)
  if (!t) throw new HttpError(404, 'Task를 찾을 수 없습니다', 'NOT_FOUND')
  tx(() => {
    logActivity({ projectId: t.projectId, taskId: id, userId, action: 'task.delete', detail: { title: t.title } })
    run('DELETE FROM tasks WHERE id = ?', id)
  })
}

// 선행 목록 통째로 바꾸기 · 같은 프로젝트 · 자기 자신 금지 · 순환 금지 (tx 안에서 호출)
export function setDeps(taskId, projectId, ids) {
  check(Array.isArray(ids) && ids.every((x) => typeof x === 'string'), 'dependsOn 은 Task id 배열입니다')
  const want = [...new Set(ids)]
  check(!want.includes(taskId), 'dependsOn: 자기 자신을 선행 Task 로 둘 수 없습니다', 'dependsOn')
  for (const d of want) {
    const r = get('SELECT project_id FROM tasks WHERE id = ?', d)
    check(r, `dependsOn: 없는 선행 Task 입니다: ${d}`, 'dependsOn')
    check(r.project_id === projectId, `dependsOn: 선행 Task 는 같은 프로젝트여야 합니다: ${d}`, 'dependsOn')
  }
  // taskId 에서 후행을 따라가다 선행 후보를 만나면 순환
  const succ = new Map()
  for (const e of all('SELECT d.task_id, d.depends_on FROM task_deps d JOIN tasks t ON t.id = d.task_id WHERE t.project_id = ?', projectId)) {
    if (e.task_id === taskId) continue
    if (!succ.has(e.depends_on)) succ.set(e.depends_on, [])
    succ.get(e.depends_on).push(e.task_id)
  }
  const path = (from, seen = new Set([from])) => {
    for (const n of succ.get(from) || []) {
      if (want.includes(n)) return [from, n]
      if (!seen.has(n)) { seen.add(n); const p = path(n, seen); if (p) return [from, ...p] }
    }
    return null
  }
  const loop = path(taskId)
  check(!loop, `dependsOn: 선후 관계가 순환합니다: ${loop ? [...loop, taskId].join(' → ') : ''}`, 'dependsOn')
  run('DELETE FROM task_deps WHERE task_id = ?', taskId)
  for (const d of want) run('INSERT INTO task_deps VALUES (?,?)', taskId, d)
}
