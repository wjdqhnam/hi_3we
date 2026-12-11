// 변경 이력 · 임시 DB(시드) · 생성 · 수정(바뀐 필드만) · 삭제 · 연쇄 조정 · 기준선 · 실패 시 기록 안 됨
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-activity-'))
process.env.DB_PATH = path.join(dir, 'pm.db')
const { seedIfEmpty, get } = await import('../src/core/db.js')
const { createTask, updateTask, deleteTask, listActivity, rescheduleProject, saveBaseline } = await import('../src/services/index.js')
seedIfEmpty()

test('생성 → 수정 → 삭제 · 누가 · 바뀐 필드만', () => {
  const t = createTask({ projectId: 'p1', title: '이력 점검', description: 'x'.repeat(100), duration: 2 }, { userId: 'u1' })
  updateTask(t.id, { title: '이력 점검', description: 'x'.repeat(100), status: 'doing', progress: 0.3 }, 'u2')
  updateTask(t.id, { blocker: ' 시안 대기 ' }, 'u2')
  updateTask(t.id, { description: 'y'.repeat(100), isNew: false })
  updateTask(t.id, { status: 'done' }, 'u2')
  deleteTask(t.id, 'u1')

  const rows = listActivity({ taskId: t.id, limit: 100 }).reverse()
  assert.deepEqual(rows.map((r) => r.action), ['task.create', 'task.update', 'task.update', 'task.update', 'task.update', 'task.delete'])
  assert.equal(rows[0].userId, 'u1')
  assert.ok(rows[0].userName)
  assert.deepEqual(rows[1].detail, { status: ['todo', 'doing'], progress: [0, 0.3] })   // 같은 값으로 보낸 title · description 은 빠짐
  assert.deepEqual(rows[2].detail, { blocker: [null, '시안 대기'] })
  assert.equal(rows[3].userId, null)
  assert.equal(rows[3].detail.description[1].length, 61)                               // 긴 글은 60자 + …
  assert.deepEqual(rows[4].detail, { status: ['doing', 'done'], progress: [0.3, 1], blocker: ['시안 대기', null] })
  assert.deepEqual(rows[5].detail, { title: '이력 점검' })
  assert.equal(get('SELECT 1 AS x FROM tasks WHERE id = ?', t.id), undefined)
})

test('아무것도 안 바뀌면 · 검사 실패면 기록 없음', () => {
  const n = () => get('SELECT COUNT(*) AS n FROM activity').n
  const before = n()
  updateTask('t1', { title: get('SELECT title FROM tasks WHERE id = ?', 't1').title }, 'u1')
  assert.throws(() => updateTask('t1', { status: 'done', duration: 0 }, 'u1'))
  assert.equal(n(), before)
})

test('연쇄 조정 적용 · 이유 · 기준선 · 프로젝트 이력 최신순', () => {
  const pv = rescheduleProject('p1', { changes: [{ taskId: 't4', duration: 8 }] })
  rescheduleProject('p1', { changes: [{ taskId: 't4', duration: 8 }], apply: true, expect: pv.moves, userId: 'u2', reason: '외부 API 지연' })
  assert.throws(() => rescheduleProject('p1', { changes: [], reason: 'x'.repeat(501) }), /reason/)
  const t4 = listActivity({ taskId: 't4', limit: 100 })[0]
  assert.equal(t4.action, 'reschedule.apply')
  assert.deepEqual(t4.detail.duration, [5, 8])
  assert.equal(t4.detail.reason, '외부 API 지연')
  saveBaseline('p1', 'u1')
  const ps = listActivity({ projectId: 'p1', limit: 3 })
  assert.equal(ps.length, 3)
  assert.equal(ps[0].action, 'baseline.save')
  assert.ok(ps[0].id > ps[1].id)
})
