// 4-2. 프로젝트 · 4-3. 프로젝트별 Task · 4-4. 문서
import { Router } from 'express'
import { run, tx } from '../core/db.js'
import { assertProjectAccess, requireRole, visibleProjectIds } from '../core/auth.js'
import { check, createProject, diffFields, docTree, getProject, listActivity, listProjects, listTasks, logActivity, projectForecast, rescheduleProject, saveBaseline, saveDoc, updateProject } from '../services/index.js'
import { isDate } from '../domain/schedule.js'

const r = Router()

// GET /projects · 프로젝트 목록 (진행률 포함)
r.get('/', (req, res) => res.json(listProjects(visibleProjectIds(req.user))))

// POST /projects · 새 프로젝트
r.post('/', requireRole('manager'), (req, res) => {
  res.status(201).json(createProject(req.body || {}, req.user.service ? null : req.user.id))
})

// GET /projects/:id · 프로젝트 1개
r.get('/:id', (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  res.json(getProject(req.params.id))
})

// PATCH /projects/:id · 프로젝트 수정
r.patch('/:id', requireRole('manager'), (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  // updateProject 의 tx 가 이 tx 에 합쳐짐 → 수정과 이력이 함께
  res.json(tx(() => {
    const before = getProject(req.params.id)
    const after = updateProject(req.params.id, req.body || {})
    const detail = diffFields(before, after, ['name', 'description', 'color', 'status', 'startDate', 'targetDate', 'members'])
    if (Object.keys(detail).length) logActivity({ projectId: req.params.id, userId: req.user.id, action: 'project.update', detail })
    return after
  }))
})

// DELETE /projects/:id · 프로젝트 삭제 (Task · 문서 함께 삭제)
r.delete('/:id', requireRole('admin'), (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  run('DELETE FROM projects WHERE id = ?', req.params.id)
  res.status(204).end()
})

// GET /projects/:id/tasks · 프로젝트별 Task
r.get('/:id/tasks', (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  res.json(listTasks({ projectId: req.params.id }))
})

// GET /projects/:id/forecast?today= · 선후 관계 · 진행 상황으로 본 예상 종료일 · 주경로 · Task 별 예상 일정
r.get('/:id/forecast', (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  check(req.query.today === undefined || isDate(req.query.today), 'today 는 YYYY-MM-DD 입니다')
  res.json(projectForecast(req.params.id, req.query.today))
})

// POST /projects/:id/baseline · 지금 계획을 기준선(승인된 원래 계획)으로 저장 · 매니저 이상
r.post('/:id/baseline', requireRole('manager'), (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  res.json(saveBaseline(req.params.id, req.user.id))
})

// POST /projects/:id/reschedule · 연쇄 일정 조정 · { changes:[{taskId, start?, duration?}], apply?, expect? }
// apply 없으면 미리보기 (아무것도 안 바뀜) · changes 비우면 기존 선후 관계 충돌만 해소
r.post('/:id/reschedule', requireRole('member'), (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  const { changes, apply, expect, reason } = req.body || {}
  res.json(rescheduleProject(req.params.id, { changes, apply: apply === true, expect, userId: req.user.id, reason }))
})

// GET /projects/:id/activity?limit= · 프로젝트 변경 이력 최신순 · 기본 50 · 최대 200
r.get('/:id/activity', (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  const n = req.query.limit === undefined ? 50 : Number(req.query.limit)
  check(Number.isInteger(n) && n > 0 && n <= 200, 'limit 는 1~200 입니다')
  res.json(listActivity({ projectId: req.params.id, limit: n }))
})

// GET /projects/:id/docs · 문서 트리
r.get('/:id/docs', (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  res.json(docTree(req.params.id))
})

// PUT /projects/:id/docs · 문서 저장 (없으면 생성)
r.put('/:id/docs', requireRole('member'), (req, res) => {
  assertProjectAccess(req.user, req.params.id)
  res.json(saveDoc(req.params.id, req.body || {}))
})

export default r
