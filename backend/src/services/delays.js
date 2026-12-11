// 일정 판정 · 지연 · 정체 · 업무량
import { all } from '../core/db.js'
import { loadUser } from '../core/auth.js'
import { addDays, scheduleOf, STALE_DAYS, staleDaysOf, todayStr } from '../domain/schedule.js'
import { listProjects } from './projects.js'
import { listTasks } from './tasks.js'

export const WINDOW_DAYS = 14      // 업무량을 보는 기간 (오늘부터 2주)

// 볼 수 있는 프로젝트의 Task + 일정 판정 (schedule.js) + 진행 정체 · 검토 대기
export function scheduledTasks({ projectIds = null, projectId, today = todayStr() } = {}) {
  const projects = Object.fromEntries(listProjects(projectId ? [projectId] : projectIds).map((p) => [p.id, p]))   // 한 프로젝트만 볼 때 전체를 만들지 않음
  const tasks = listTasks({ projectIds, projectId }).filter((t) => projects[t.projectId])
  const open = new Set(tasks.filter((t) => t.status !== 'done' && t.status !== 'hold').map((t) => t.id))   // 보류 선행은 막지 않음
  const byId = new Map(tasks.map((t) => [t.id, t]))
  return tasks
    .map((t) => {
      const blockedBy = t.dependsOn.filter((d) => open.has(d))
      const s = scheduleOf(t, projects[t.projectId].startDate, today, byId)
      const staleDays = staleDaysOf(t, today)
      return {
        ...t, projectName: projects[t.projectId].name, ...s,
        staleDays, stale: staleDays >= STALE_DAYS,
        blockedBy,
        // 검토 대기 → 검토자 · 선행 미완료로 시작 못 함 → 선행 담당자를 챙길 일
        waitingOn: t.status === 'review' ? 'review' : t.status === 'todo' && blockedBy.length ? 'predecessor' : null,
      }
    })
}

// 지연 Task · 마감 초과 · 진행 지연 · 진행 정체 · 초과 일수 큰 순 → SPI 낮은 순 · 선행 대기(waiting)는 빠짐 (원인인 선행이 목록에 있음)
export function listDelayed(opts) {
  return scheduledTasks(opts)
    .filter((t) => t.state === 'overdue' || t.state === 'behind' || t.stale)
    .sort((a, b) => b.daysLate - a.daysLate || (a.spi ?? 1) - (b.spi ?? 1))
}

// Task 가 실제로 붙잡는 날짜 구간 · 늦어진 Task 는 끝날 때까지(예상 완료일 · 없으면 남은 일만큼 오늘부터)
function busySpan(t, today) {
  if ((t.plannedState ?? t.state) === 'overdue' || t.forecastLateDays > 0) {
    const end = t.forecastDate || addDays(today, Math.max(1, Math.ceil(t.duration * (1 - (t.progress || 0)))) - 1)
    return [t.startDate, end < today ? today : end]
  }
  return [t.startDate, t.dueDate]
}

// 담당자별 업무량 · 뷰어 제외 · 볼 수 있는 프로젝트 기준
// busyDays = 앞으로 14일 중 일이 하나라도 걸린 날 수 (겹친 Task 는 한 번만) · 같은 날 2개 이상 겹친 날 = overlapDays
export function workload(opts = {}) {
  const today = opts.today || todayStr()
  const open = scheduledTasks({ ...opts, today }).filter((t) => t.state !== 'done' && t.state !== 'hold')
  const days = Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(today, i))
  const visible = opts.projectIds ?? null
  return all("SELECT id FROM users WHERE role != 'viewer' ORDER BY rowid").map((r) => {
    const u = loadUser(r.id)
    const mine = open.filter((t) => t.assignee === u.id)
    const spans = mine.map((t) => busySpan(t, today))
    const load = days.map((d) => spans.filter(([a, b]) => a <= d && d <= b).length)
    return {
      userId: u.id, loginId: u.loginId, name: u.name, role: u.role,
      projects: u.role === 'admin' ? 'all' : u.projects.filter((pid) => !visible || visible.includes(pid)),
      openTasks: mine.length,
      busyDays: load.filter((n) => n > 0).length,
      overlapDays: load.filter((n) => n > 1).length,
      windowDays: WINDOW_DAYS,
      delayedTasks: mine.filter((t) => t.state === 'overdue' || t.state === 'behind').length,
      staleTasks: mine.filter((t) => t.stale).length,
    }
  })
}
