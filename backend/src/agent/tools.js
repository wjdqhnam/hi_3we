// 에이전트 tool · MCP 서버가 제공하는 tool과 같은 이름 · 같은 동작
// 서비스 안 에이전트는 DB를 바로 쓰고, 외부 Agent(Claude · GPT)는 MCP 서버 → REST API 로 같은 일을 한다
// 쓰기 tool(create_task · update_task)은 바로 실행하지 않고 제안(proposal)을 DB 에 저장 → 사람이 승인하면 저장된 args 로 다시 runTool
import { randomUUID } from 'node:crypto'
import { canAccessProject, loadUser, visibleProjectIds } from '../core/auth.js'
import { all, run } from '../core/db.js'
import { createTask, dayIndex, getProject, listDelayed, listProjects, listTasks, projectForecast, searchDocs, TASK_STATUS, updateTask, workload } from '../services/index.js'
import { addDays } from '../domain/schedule.js'

export const PROPOSAL_TTL = 30 * 60_000

// 제안 저장 · 화면에 보낼 view 는 ctx.proposals 로
function propose(ctx, tool, args, view) {
  const id = randomUUID(), now = Date.now()
  run('DELETE FROM agent_proposals WHERE created_at < ?', now - 86400_000)
  run('INSERT INTO agent_proposals (id, user_id, tool, args, created_at) VALUES (?,?,?,?,?)', id, ctx.user.id, tool, JSON.stringify(args), now)
  ctx.proposals.push({ id, tool, ...view })
  return { ok: true, note: '제안을 사용자 화면에 보냈습니다. 사용자가 승인해야 반영됩니다. 아직 반영되지 않았습니다.' }
}

const STATUS_LB = { todo: '대기', doing: '진행', review: '검토', done: '완료', hold: '보류' }
const userNames = () => Object.fromEntries(all('SELECT id, name FROM users').map((u) => [u.id, u.name]))

// 담당자 이름 · 아이디 → 사용자 (뷰어 제외 · 프로젝트 접근 가능) · 비우면 null · 못 찾으면 오류 (승인 때 엉뚱한 사람이 들어가지 않게)
function findAssignee(v, projectId) {
  if (typeof v !== 'string' || !v.trim()) return null
  const key = v.trim()
  const u = all("SELECT id, name, login_id FROM users WHERE role != 'viewer'").find((x) => x.name === key || x.login_id === key || x.id === key)
  if (!u) throw new Error(`담당자를 찾을 수 없습니다: ${key}`)
  if (!canAccessProject(loadUser(u.id), projectId)) throw new Error(`${u.name} 은(는) 이 프로젝트에 접근할 수 없습니다`)
  return u
}

// tool 정의 (llm.js 가 Claude tool 형식으로 바꿔 씀)
export const TOOL_DEFS = [
  {
    type: 'function',
    function: {
      name: 'list_projects',
      description: '프로젝트 목록 · id · 이름 · 상태 · 진행률(0~1) · Task 수',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_docs',
      description: '기획/설계 md 문서를 검색해 일부 내용을 돌려준다',
      parameters: {
        type: 'object',
        properties: { q: { type: 'string', description: '검색어' }, projectId: { type: 'string', description: '프로젝트 id (선택)' } },
        required: ['q'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_tasks',
      description: '프로젝트의 Task 목록 · 상태 · 진행률 · 담당자 · 계획 시작/마감 · 막힘 메모(blocker) · 선행 Task. 막힘 메모는 지연이 아닌 Task 에도 있으니 막힌 Task 를 물으면 이걸로 확인',
      parameters: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_new_tasks',
      description: 'Agent가 등록하고 아직 확인되지 않은 새 Task 목록',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_task',
      description: 'Task 등록을 제안한다. 실제 등록은 사용자가 화면에서 승인한 뒤에 된다',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          title: { type: 'string', description: 'Task 이름' },
          due: { type: 'string', description: '마감 (예: 금요일, 2026-12-11) · 모르면 미정' },
          assignee: { type: 'string', description: '담당자 이름 또는 아이디 (선택) · 제목에 넣지 말 것' },
        },
        required: ['projectId', 'title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_task',
      description: 'Task 상태 · 진행률 변경을 제안한다. 실제 변경은 사용자가 화면에서 승인한 뒤에 된다',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          status: { type: 'string', enum: TASK_STATUS },
          progress: { type: 'number', description: '0~1' },
        },
        required: ['id'],
      },
    },
  },
]

TOOL_DEFS.push(
  {
    type: 'function',
    function: {
      name: 'find_delayed_tasks',
      description: '일정이 밀린 Task · overdue(마감 초과 · daysLate 일) · behind(진행 지연 · SPI = 실제 진행률 ÷ 계획 진행률 < 0.8) · stale(staleDays 일째 진행률 그대로) · waitingOn=review(검토 대기) · predecessor(선행 blockedBy 미완료) · blocker = 확인된 막힘 메모 · forecastDate = 지금 속도로 끝나는 예상일',
      parameters: { type: 'object', properties: { projectId: { type: 'string', description: '프로젝트 id (선택)' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_workload',
      description: '담당자별 업무량 · 앞으로 14일 중 바쁜 날(busyDays) · 겹친 날(overlapDays) · 지연 · 정체 Task 수 (재배치할 사람 고르기)',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_project_forecast',
      description: '프로젝트 예상 종료일 · 목표일까지 여유(daysToTarget, 음수 = 넘김) · 기준선 대비 · 85% 확률 종료일(p85End) · 목표일 달성 확률(onTimeChance) · 주경로. 목표일을 지킬 수 있는지 물으면 이걸로 답한다',
      parameters: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] },
    },
  },
)

// tool 실행 · ctx = { user, proposals[], approved? } · approved = /agent/approve 가 저장된 제안을 실행할 때만 true
export function runTool(name, args, ctx) {
  const ids = visibleProjectIds(ctx.user)
  const need = (pid) => {
    const p = pid && getProject(pid)
    if (!p || !canAccessProject(ctx.user, pid)) throw new Error(`접근할 수 없는 프로젝트: ${pid}`)
    return p
  }
  switch (name) {
    case 'list_projects':
      return listProjects(ids).map(({ id, name, status, progress, taskCount }) => ({ id, name, status, progress, taskCount }))
    case 'search_docs':
      return searchDocs(String(args.q || ''), ids, args.projectId)
    case 'list_tasks':
      need(args.projectId)
      {
        const p = getProject(args.projectId), names = userNames()
        const ts = listTasks({ projectId: args.projectId }), title = Object.fromEntries(ts.map((t) => [t.id, t.title]))
        return ts.map(({ id, title: tt, status, progress, assignee, start, duration, blocker, dependsOn }) => ({
          id, title: tt, status: STATUS_LB[status], progress, assignee: names[assignee] ?? null,
          start: addDays(p.startDate, start), due: addDays(p.startDate, start + duration - 1), blocker: blocker || null, dependsOn: (dependsOn || []).map((d) => title[d] ?? d),
        }))
      }
    case 'get_new_tasks':
      return listTasks({ projectIds: ids, isNew: true }).map(({ id, projectId, title, status }) => ({ id, projectId, title, status: STATUS_LB[status] }))
    case 'create_task': {
      const p = need(args.projectId)
      const title = typeof args.title === 'string' ? args.title.trim() : ''
      if (!title) throw new Error('title 이 필요합니다')
      if (title.length > 200) throw new Error('title 은 200자 이하입니다')
      const due = (typeof args.due === 'string' && args.due.trim().slice(0, 50)) || '미정'
      const who = findAssignee(args.assignee, p.id)
      if (!ctx.approved) return propose(ctx, name, { projectId: p.id, title, due, assignee: who?.id ?? null }, { title, projectId: p.id, projectName: p.name, status: 'todo', due, assigneeName: who?.name ?? null })
      return createTask({ projectId: p.id, title, description: `마감 · ${due}`, status: 'todo', assignee: args.assignee || null, start: Math.max(0, dayIndex(p.startDate)), duration: 3 }, { byAgent: true, userId: ctx.user.id })
    }
    case 'update_task': {
      if (ctx.user.role === 'viewer') throw new Error('뷰어는 Task를 바꿀 수 없습니다')
      const t = listTasks({ projectIds: ids }).find((x) => x.id === args.id)
      if (!t) throw new Error(`Task를 찾을 수 없습니다: ${args.id}`)
      if (args.status !== undefined && !TASK_STATUS.includes(args.status)) throw new Error(`status 는 ${TASK_STATUS.join(' · ')} 중 하나입니다`)
      if (args.progress !== undefined && !(typeof args.progress === 'number' && args.progress >= 0 && args.progress <= 1)) throw new Error('progress 는 0~1 입니다')
      const changes = { ...(args.status !== undefined && { status: args.status }), ...(args.progress !== undefined && { progress: args.progress }) }
      if (!Object.keys(changes).length) throw new Error('바꿀 내용(status · progress)이 없습니다')
      if (!ctx.approved) {
        const diff = Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, { from: t[k], to: v }]))
        return propose(ctx, name, { id: t.id, ...changes }, { taskId: t.id, title: t.title, projectId: t.projectId, projectName: getProject(t.projectId)?.name, changes: diff })
      }
      return updateTask(t.id, changes, ctx.user.id)
    }
    case 'find_delayed_tasks': {
      if (args.projectId) need(args.projectId)
      // 담당자는 id 대신 이름으로 (답변에 u3 같은 id 가 그대로 나옴)
      const names = userNames()
      return listDelayed({ projectIds: ids, projectId: args.projectId }).map(({ id, projectName, title, assignee, state, daysLate, spi, dueDate, forecastDate, stale, staleDays, waitingOn, blockedBy, blocker }) =>
        ({ id, projectName, title, assignee: names[assignee] ?? assignee, state, daysLate, spi, dueDate, forecastDate, stale, staleDays, waitingOn, blockedBy, blocker }))
    }
    case 'get_workload':
      return workload({ projectIds: ids })
    case 'get_project_forecast': {
      const p = need(args.projectId)
      const f = projectForecast(p.id)
      const title = Object.fromEntries(f.tasks.map((t) => [t.id, t.title]))
      return {
        project: p.name, today: f.today, plannedEnd: f.plannedEnd, projectedEnd: f.projectedEnd, slipDays: f.slipDays, targetDate: f.targetDate, daysToTarget: f.daysToTarget,
        baselineSlipDays: f.baselineSlipDays, p50End: f.chance?.p50End, p85End: f.chance?.p85End, onTimeChance: f.chance?.onTimeChance,
        criticalPath: f.criticalPath.map((id) => title[id] ?? id),
      }
    }
    default:
      throw new Error(`없는 tool: ${name}`)
  }
}
