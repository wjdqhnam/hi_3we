// 에이전트 도구 · 임시 DB(시드) · Task 등록 담당자 · Task 목록의 막힘 메모 · 예측 도구
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-agent-'))
process.env.DB_PATH = path.join(dir, 'pm.db')
const { seedIfEmpty } = await import('../src/core/db.js')
const { loadUser } = await import('../src/core/auth.js')
const { runTool } = await import('../src/agent/tools.js')
const { createTask, getTask, updateTask } = await import('../src/services/index.js')
seedIfEmpty()

const ctx = (extra = {}) => ({ user: loadUser('u1'), proposals: [], ...extra })

test('Task 등록 · 담당자는 이름으로 받아 제안에 보이고 승인하면 id 로 들어감', () => {
  const c = ctx()
  runTool('create_task', { projectId: 'p1', title: '담당자 점검', assignee: '박개발' }, c)
  assert.equal(c.proposals[0].assigneeName, '박개발')
  assert.equal(c.proposals[0].title, '담당자 점검')
  const t = runTool('create_task', { projectId: 'p1', title: '담당자 점검', assignee: 'u3' }, ctx({ approved: true }))
  assert.equal(getTask(t.id).assignee, 'u3')
})

test('Task 등록 · 뷰어 · 없는 사람 · 프로젝트 접근 없는 사람은 거절', () => {
  assert.throws(() => runTool('create_task', { projectId: 'p1', title: 'x', assignee: '정뷰어' }, ctx()), /찾을 수 없습니다/)
  assert.throws(() => runTool('create_task', { projectId: 'p1', title: 'x', assignee: '없는사람' }, ctx()), /찾을 수 없습니다/)
  assert.throws(() => runTool('create_task', { projectId: 'p1', title: 'x', assignee: '최개발' }, ctx()), /접근할 수 없습니다/)
  const c = ctx()
  runTool('create_task', { projectId: 'p1', title: '담당 없음' }, c)
  assert.equal(c.proposals[0].assigneeName, null)
})

test('Task 목록 · 지연이 아닌 Task 의 막힘 메모와 담당자 이름 · 날짜', () => {
  const t = createTask({ projectId: 'p1', title: '막힘 점검', assignee: 'u3', start: 30, duration: 2 }, { userId: 'u1' })
  updateTask(t.id, { blocker: '시안 대기' }, 'u1')
  const row = runTool('list_tasks', { projectId: 'p1' }, ctx()).find((x) => x.id === t.id)
  assert.equal(row.blocker, '시안 대기')
  assert.equal(row.assignee, '박개발')
  assert.match(row.start, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(row.due > row.start)
})

test('예측 도구 · 주경로는 제목 · 확률 종료일 포함 · 접근 없는 프로젝트는 거절', () => {
  const f = runTool('get_project_forecast', { projectId: 'p1' }, ctx())
  assert.ok(f.projectedEnd && f.p85End)
  assert.ok(f.criticalPath.every((x) => !/^t[a-z0-9]{8,}$/.test(x)))
  assert.throws(() => runTool('get_project_forecast', { projectId: 'p2' }, { user: loadUser('u3'), proposals: [] }), /접근할 수 없는/)
})
