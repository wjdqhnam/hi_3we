// 프로젝트 조회 · 생성 · 수정
import { all, get, newId, run, tx } from '../core/db.js'
import { addDays, diffDays, isDate } from '../domain/schedule.js'
import { check, inList, isColor, isIdList, isText, MAX_DAYS, pick, PROJECT_STATUS, toProject } from './_shared.js'

export function listProjects(ids) {           // ids = null 이면 전체
  const rows = ids === null ? all('SELECT * FROM projects ORDER BY rowid')
    : all(`SELECT * FROM projects WHERE id IN (${inList(ids)}) ORDER BY rowid`, ...ids)
  return rows.map(toProject)
}
export const getProject = (id) => toProject(get('SELECT * FROM projects WHERE id = ?', id))

export function createProject(input, creatorId) {
  check(typeof input.name === 'string' && input.name.trim(), 'name 은 필수입니다')
  check(input.color === undefined || isColor(input.color), 'color 형식은 #RRGGBB 입니다')
  check(input.startDate === undefined || isDate(input.startDate), 'startDate 형식은 YYYY-MM-DD 입니다')
  check(isText(input.description), 'description 은 5000자 이하 문자열입니다')
  check(input.members === undefined || isIdList(input.members), 'members 는 사용자 id 배열입니다')
  const colors = ['#2F6FEB', '#F59F00', '#12B886', '#7C5CFF', '#F03E3E']
  const id = newId('p')
  const n = get('SELECT COUNT(*) AS n FROM projects').n
  const now = Date.now()
  tx(() => {
    run('INSERT INTO projects (id, name, description, color, status, start_date) VALUES (?,?,?,?,?,?)',
      id, input.name.trim(), input.description || '', input.color || colors[n % colors.length], '대기',
      input.startDate || new Date().toISOString().slice(0, 10))
    const members = new Set([...(input.members || []), ...(creatorId ? [creatorId] : [])])
    for (const m of members) {
      if (!get('SELECT 1 FROM users WHERE id = ?', m)) continue
      run('INSERT INTO project_members VALUES (?,?)', id, m)
      run('INSERT OR IGNORE INTO user_project_access VALUES (?,?)', m, id)
    }
    for (const f of ['기획', '설계']) run('INSERT INTO docs (project_id, folder, name, content, updated_at) VALUES (?,?,NULL,\'\',?)', id, f, now)
  })
  return getProject(id)
}

export function updateProject(id, input) {
  const p = pick(input, ['name', 'description', 'color', 'status', 'startDate', 'targetDate', 'members'])
  check(p.targetDate === undefined || p.targetDate === null || isDate(p.targetDate), 'targetDate 는 YYYY-MM-DD 또는 null 입니다')
  check(p.name === undefined || (typeof p.name === 'string' && p.name.trim()), 'name 은 비울 수 없습니다')
  check(p.color === undefined || isColor(p.color), 'color 형식은 #RRGGBB 입니다')
  check(p.status === undefined || PROJECT_STATUS.includes(p.status), `status 는 ${PROJECT_STATUS.join(' · ')} 중 하나입니다`)
  check(p.startDate === undefined || isDate(p.startDate), 'startDate 형식은 YYYY-MM-DD 입니다')
  check(p.members === undefined || isIdList(p.members), 'members 는 사용자 id 배열입니다')
  check(isText(p.description), 'description 은 5000자 이하 문자열입니다')
  // Task.start 는 프로젝트 시작일 기준 일수 → 시작일을 옮기면 같은 만큼 반대로 보정해야 실제 날짜 · 기준선이 그대로
  const cur = get('SELECT start_date FROM projects WHERE id = ?', id)?.start_date
  const shift = p.startDate !== undefined && cur ? diffDays(cur, p.startDate) : 0
  if (shift) {
    const r = get('SELECT MIN(start) AS lo, MAX(start) AS hi, MIN(baseline_start) AS blo, MAX(baseline_start) AS bhi FROM tasks WHERE project_id = ?', id)
    const lo = Math.min(r.lo ?? Infinity, r.blo ?? Infinity), hi = Math.max(r.hi ?? -Infinity, r.bhi ?? -Infinity)
    check(lo === Infinity || lo - shift >= 0, `시작일은 ${addDays(cur, lo)} 이후로 옮길 수 없습니다 (가장 먼저 시작하는 Task 보다 늦어짐)`)
    check(hi === -Infinity || hi - shift <= MAX_DAYS, `시작일을 그만큼 앞당길 수 없습니다 (Task 가 시작일에서 ${MAX_DAYS}일을 넘김)`)
  }
  tx(() => {
    if (shift) run('UPDATE tasks SET start = start - ?, baseline_start = baseline_start - ? WHERE project_id = ?', shift, shift, id)
    const cols = { name: 'name', description: 'description', color: 'color', status: 'status', startDate: 'start_date', targetDate: 'target_date' }
    for (const [k, c] of Object.entries(cols)) if (p[k] !== undefined) run(`UPDATE projects SET ${c} = ? WHERE id = ?`, p[k], id)
    if (p.members) {
      run('DELETE FROM project_members WHERE project_id = ?', id)
      // 생성 때처럼 멤버가 되면 접근 권한도 줌 · 빼도 권한은 그대로 (권한 회수는 관리자가 권한 화면에서)
      for (const m of new Set(p.members)) if (get('SELECT 1 FROM users WHERE id = ?', m)) {
        run('INSERT INTO project_members VALUES (?,?)', id, m)
        run('INSERT OR IGNORE INTO user_project_access VALUES (?,?)', m, id)
      }
    }
  })
  return getProject(id)
}

// 프로젝트 시작일부터 오늘까지 일 수 (간트차트 start)
export function dayIndex(startDate, date = new Date()) {
  const s = new Date(startDate + 'T00:00:00')
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((d - s) / 86400000)
}
