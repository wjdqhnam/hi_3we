// 예측 · 일일 스냅샷 · 변화 요약 · 기준선 · 연쇄 조정
import { all, get, run, tx } from '../core/db.js'
import { HttpError } from '../core/auth.js'
import { addDays, diffDays, forecastProject, isDate, planReschedule, simulateProject, todayStr } from '../domain/schedule.js'
import { isInt, MAX_DAYS, check } from './_shared.js'
import { getProject, listProjects } from './projects.js'
import { listTasks } from './tasks.js'
import { listDelayed, scheduledTasks } from './delays.js'
import { logActivity } from './activity.js'

// 프로젝트 예상 종료 · 주경로 · Task 별 예상 일정 (schedule.js forecastProject)
export function projectForecast(projectId, today = todayStr(), withChance = true) {
  const p = getProject(projectId)
  const tasks = listTasks({ projectId })
  const f = forecastProject(tasks, p.startDate, today)
  return {
    projectId, projectName: p.name, startDate: p.startDate, today, ...f,
    targetDate: p.targetDate, baselineAt: p.baselineAt,
    // 양수 = 목표일까지 남는 여유 · 음수 = 목표일을 넘김
    daysToTarget: p.targetDate && f.projectedEnd ? diffDays(f.projectedEnd, p.targetDate) : null,
    ...(withChance && { chance: simulateProject(tasks, p.startDate, today, { targetDate: p.targetDate }) }),
  }
}

// ---------------------------------------------------------------- 일일 변화 요약
function snapshotOf(projectId, today) {
  const f = projectForecast(projectId, today, false)   // 몬테카를로 500회는 기록에 안 씀
  const delayed = listDelayed({ projectId, today }).map(({ id, title, state, daysLate, stale, startDelayDays }) => ({ id, title, state, daysLate, stale, startDelayDays }))
  // 막힘 메모는 지연 목록과 따로 비교 (메모가 바뀌어도 해결로 세지 않게 · 대기 중인 Task 의 메모도 보이게)
  const blockers = Object.fromEntries(listTasks({ projectId }).filter((t) => t.status !== 'done' && t.status !== 'hold' && t.blocker).map((t) => [t.id, t.blocker]))
  return { projectedEnd: f.projectedEnd, daysToTarget: f.daysToTarget, baselineSlipDays: f.baselineSlipDays, delayed, blockers }
}

// 오늘 상태 저장 (하루 한 칸 · 같은 날은 덮어씀 → 다음 날 비교 기준은 그날의 마지막 상태)
export function takeSnapshots(today = todayStr()) {
  for (const p of all('SELECT id FROM projects')) {
    run('INSERT OR REPLACE INTO schedule_snapshots VALUES (?,?,?,?)', today, p.id, JSON.stringify(snapshotOf(p.id, today)), Date.now())
  }
}

// 지난 기록 대비 변화 · 새로 밀린 Task · 해결된 Task · 더 나빠진 Task(마감 초과로 넘어감 · 정체 시작) · 예상 종료일 변화
export function dailyDigest({ projectIds = null, projectId, today = todayStr() } = {}) {
  return listProjects(projectIds).filter((p) => !projectId || p.id === projectId).map((p) => {
    const now = snapshotOf(p.id, today)
    const prev = get('SELECT day, data FROM schedule_snapshots WHERE project_id = ? AND day < ? ORDER BY day DESC LIMIT 1', p.id, today)
    const out = { projectId: p.id, projectName: p.name, today, since: prev?.day ?? null, projectedEnd: now.projectedEnd, daysToTarget: now.daysToTarget, delayedCount: now.delayed.length }
    if (!prev) return { ...out, note: '비교할 지난 기록이 없음 (오늘부터 기록)' }
    const was = JSON.parse(prev.data)
    const before = new Map(was.delayed.map((d) => [d.id, d])), after = new Map(now.delayed.map((d) => [d.id, d]))
    const cur = new Map(scheduledTasks({ projectId: p.id, today }).map((t) => [t.id, t]))
    // 해결 = 어제 지연 목록에 있었고 오늘 없음 · resolution = done(완료) · recovered(진행 중인데 정상 회복) · deleted · 어제 상태는 previousState
    const resolvedNow = (d) => {
      const t = cur.get(d.id)
      return { id: d.id, title: t?.title ?? d.title, state: t?.state ?? 'deleted', resolution: !t ? 'deleted' : t.state === 'done' || t.state === 'hold' ? t.state : 'recovered', daysLate: t?.daysLate ?? 0, stale: t?.stale ?? false, previousState: d.state, previousDaysLate: d.daysLate, previousStale: d.stale }
    }
    return {
      ...out,
      projectedEndChange: was.projectedEnd && now.projectedEnd ? diffDays(was.projectedEnd, now.projectedEnd) : null,
      previousProjectedEnd: was.projectedEnd,
      newlyDelayed: now.delayed.filter((d) => !before.has(d.id)),
      resolved: was.delayed.filter((d) => !after.has(d.id)).map(resolvedNow),
      // 막힘 메모가 생김 · 바뀜 · 지워짐 (완료된 Task 제외 · 예전 스냅샷엔 기록이 없어 빈 목록)
      blockerChanged: was.blockers ? [...new Set([...Object.keys(was.blockers), ...Object.keys(now.blockers)])]
        .filter((id) => was.blockers[id] !== now.blockers[id] && cur.has(id) && cur.get(id).state !== 'done' && cur.get(id).state !== 'hold')
        .map((id) => ({ id, title: cur.get(id).title, state: cur.get(id).state, blocker: now.blockers[id] ?? null, previousBlocker: was.blockers[id] ?? null })) : [],
      worsened: now.delayed.filter((d) => before.has(d.id) && ((d.state === 'overdue' && before.get(d.id).state !== 'overdue') || (d.stale && !before.get(d.id).stale))),
    }
  })
}

// 기준선 저장 · 지금 계획(시작 · 기간)을 '승인된 원래 계획'으로 · 이후 조정은 기준선 대비로 보임
export function saveBaseline(projectId, userId = null) {
  getProject(projectId)
  tx(() => {
    const n = run('UPDATE tasks SET baseline_start = start, baseline_duration = duration WHERE project_id = ?', projectId).changes
    run('UPDATE projects SET baseline_at = ? WHERE id = ?', Date.now(), projectId)
    logActivity({ projectId, userId, action: 'baseline.save', detail: { taskCount: Number(n) } })
  })
  return projectForecast(projectId)
}

// 연쇄 조정 · changes = [{ taskId, start?: 'YYYY-MM-DD', duration? }] · apply=false 면 미리보기만
// expect = 미리보기에서 받은 moves · 그 사이 데이터가 바뀌어 결과가 다르면 409
// userId · reason = 이력용 (reason 은 선택 · 500자 이하)
export function rescheduleProject(projectId, { changes = [], apply = false, expect, userId = null, reason } = {}) {
  check(Array.isArray(changes), 'changes 는 배열입니다')
  check(reason === undefined || reason === null || (typeof reason === 'string' && reason.length <= 500), 'reason 은 500자 이하 문자열입니다')
  check(expect === undefined || (Array.isArray(expect) && expect.every((m) => m && m.to && m.taskId)), 'expect 는 미리보기의 moves 배열입니다')
  const p = getProject(projectId)
  const tasks = listTasks({ projectId })
  const plan = changes.map((c) => {
    check(c && typeof c.taskId === 'string', 'changes[].taskId 가 필요합니다')
    check(c.start === undefined || isDate(c.start), 'changes[].start 는 YYYY-MM-DD 입니다')
    check(c.duration === undefined || (isInt(c.duration) && c.duration > 0 && c.duration <= MAX_DAYS), `changes[].duration 은 1~${MAX_DAYS} 입니다`)
    const start = c.start === undefined ? undefined : diffDays(p.startDate, c.start)
    check(start === undefined || (start >= 0 && start <= MAX_DAYS), `시작일은 프로젝트 시작일(${p.startDate}) 이후여야 합니다`)
    return { taskId: c.taskId, start, duration: c.duration }
  })
  let r
  try { r = planReschedule(tasks, plan) } catch (e) { throw new HttpError(400, e.message, 'BAD_REQUEST') }
  const moves = r.moves.map((m) => ({
    ...m,
    from: { ...m.from, startDate: addDays(p.startDate, m.from.start), endDate: addDays(p.startDate, m.from.start + m.from.duration - 1) },
    to: { ...m.to, startDate: addDays(p.startDate, m.to.start), endDate: addDays(p.startDate, m.to.start + m.to.duration - 1) },
  }))
  for (const m of moves) check(m.to.start + m.to.duration <= MAX_DAYS, `밀린 일정이 너무 깁니다 (${m.title})`)
  const key = (ms) => JSON.stringify((ms || []).map((m) => [m.taskId, m.to.start, m.to.duration]))
  if (apply && expect !== undefined && key(expect) !== key(moves)) {
    throw new HttpError(409, '미리보기 이후 일정이 바뀌었습니다. 다시 미리보기를 받으세요', 'CONFLICT')
  }
  // 움직인 Task 마다 한 줄 · Task 이력에서도 보이게
  if (apply) tx(() => {
    for (const m of moves) {
      run('UPDATE tasks SET start = ?, duration = ? WHERE id = ?', m.to.start, m.to.duration, m.taskId)
      const detail = { title: m.title, cause: m.cause, start: [m.from.startDate, m.to.startDate], duration: [m.from.duration, m.to.duration], ...(reason?.trim() && { reason: reason.trim() }) }
      logActivity({ projectId, taskId: m.taskId, userId, action: 'reschedule.apply', detail })
    }
  })
  const plannedEnd = (ts) => ts.reduce((a, t) => Math.max(a, t.start + t.duration - 1), 0)
  return {
    projectId, applied: apply, moves, warnings: r.warnings,
    plannedEnd: { before: addDays(p.startDate, plannedEnd(tasks)), after: addDays(p.startDate, plannedEnd(r.tasks)) },
  }
}
