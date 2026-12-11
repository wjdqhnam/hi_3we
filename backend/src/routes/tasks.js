// 4-3. Task
import { Router } from 'express'
import { assertProjectAccess, HttpError, requireRole, visibleProjectIds } from '../core/auth.js'
import { check, createTask, deleteTask, getTask, listActivity, listDelayed, listTasks, TASK_STATUS, updateTask, workload, dailyDigest } from '../services/index.js'
import { isDate } from '../domain/schedule.js'

const r = Router()

// GET /tasks · 전체 Task · ?status=todo&sort=recent&limit=5
r.get('/', (req, res) => {
  const { status, sort, limit } = req.query
  check(status === undefined || TASK_STATUS.includes(status), `status 는 ${TASK_STATUS.join(' · ')} 중 하나입니다`)
  const n = limit === undefined ? undefined : Number(limit)
  check(n === undefined || (Number.isInteger(n) && n > 0 && n <= 500), 'limit 는 1~500 입니다')
  res.json(listTasks({ projectIds: visibleProjectIds(req.user), status, sort, limit: n }))
})

// GET /tasks/new · Agent가 등록한 새 Task (/tasks/:id 보다 먼저 등록)
r.get('/new', (req, res) => {
  res.json(listTasks({ projectIds: visibleProjectIds(req.user), isNew: true, sort: 'recent' }))
})

// ?projectId=p1&today=2026-12-10 · today 는 시연 · 테스트용 (없으면 서버 날짜)
function scheduleQuery(req) {
  const { projectId, today } = req.query
  check(today === undefined || isDate(today), 'today 는 YYYY-MM-DD 입니다')
  check(projectId === undefined || typeof projectId === 'string', 'projectId 는 하나만 넣습니다')
  if (projectId !== undefined) assertProjectAccess(req.user, projectId)
  return { projectIds: visibleProjectIds(req.user), projectId, today }
}

// GET /tasks/delayed · 마감 초과 · 진행 지연(SPI < 0.8) Task
r.get('/delayed', (req, res) => res.json(listDelayed(scheduleQuery(req))))

// GET /tasks/digest · 지난 기록 대비 변화 (새로 밀림 · 해결 · 더 나빠짐 · 예상 종료일 변화)
r.get('/digest', (req, res) => res.json(dailyDigest(scheduleQuery(req))))

// GET /tasks/workload · 담당자별 미완료 Task 수 · 남은 일수 · 지연 수
r.get('/workload', (req, res) => res.json(workload(scheduleQuery(req))))

function findTask(user, id) {
  const t = getTask(id)
  if (!t) throw new HttpError(404, 'Task를 찾을 수 없습니다', 'NOT_FOUND')
  assertProjectAccess(user, t.projectId)
  return t
}

// POST /tasks · Task 등록 · MCP 서비스 토큰으로 만들면 createdBy = agent · isNew = true
r.post('/', requireRole('member'), (req, res) => {
  const body = req.body || {}
  check(typeof body.projectId === 'string' && body.projectId, 'projectId 는 필수입니다')
  assertProjectAccess(req.user, body.projectId)
  res.status(201).json(createTask(body, { byAgent: !!req.user.service, userId: req.user.id }))
})

// PATCH /tasks/:id · Task 수정 · 상태 변경
r.patch('/:id', requireRole('member'), (req, res) => {
  findTask(req.user, req.params.id)
  res.json(updateTask(req.params.id, req.body || {}, req.user.id))
})

// DELETE /tasks/:id · Task 삭제
r.delete('/:id', requireRole('manager'), (req, res) => {
  findTask(req.user, req.params.id)
  deleteTask(req.params.id, req.user.id)
  res.status(204).end()
})

// GET /tasks/:id/activity · 변경 이력 최신순 100개 · 지운 Task 도 이력이 있으면 그 프로젝트 권한으로 보여 줌
r.get('/:id/activity', (req, res) => {
  const t = getTask(req.params.id)
  const rows = listActivity({ taskId: req.params.id, limit: 100 })
  if (!t && !rows.length) throw new HttpError(404, 'Task를 찾을 수 없습니다', 'NOT_FOUND')
  assertProjectAccess(req.user, t ? t.projectId : rows[0].projectId)
  res.json(rows)
})

export default r
