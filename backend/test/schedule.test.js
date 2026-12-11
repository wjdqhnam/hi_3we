// 일정 판정(schedule.js) 단위 테스트 · npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isDate, scheduleOf } from '../src/domain/schedule.js'

const S = '2026-12-01'
const t = (kw = {}) => ({ status: 'doing', start: 0, duration: 5, progress: 0, ...kw })   // 12/1 ~ 12/5

test('마감일 계산 · 마감일 당일 포함', () => {
  const r = scheduleOf(t({ status: 'todo', start: 2, duration: 3 }), S, '2026-12-01')   // doing 이면 시작 전이어도 onTrack (UAT notStarted 버그)
  assert.equal(r.startDate, '2026-12-03')
  assert.equal(r.dueDate, '2026-12-05')
  assert.equal(r.state, 'notStarted')
})

test('마감 초과 · 초과 일수', () => {
  const r = scheduleOf(t({ progress: 0.5 }), S, '2026-12-07')
  assert.equal(r.state, 'overdue')
  assert.equal(r.daysLate, 2)
})

test('마감일 당일은 초과 아님', () => {
  assert.equal(scheduleOf(t({ progress: 0.9 }), S, '2026-12-05').state, 'onTrack')
})

test('SPI < 0.8 이면 진행 지연 · 예상 완료일', () => {
  const r = scheduleOf(t({ progress: 0.2 }), S, '2026-12-03')   // 계획 75%(평일 3/4) · 실제 20% → SPI 0.27
  assert.equal(r.state, 'behind')
  assert.equal(r.spi, 0.27)
  assert.equal(r.forecastDate, '2026-12-21')                       // 평일 3일에 20% → 평일 15일 · 주말 건너뜀
  assert.equal(r.forecastLateDays, 16)
  assert.equal(r.daysLate, 0)
})

test('SPI 0.8 경계 · 0.8 은 정상', () => {
  assert.equal(scheduleOf(t({ duration: 10, progress: 0.4 }), S, '2026-12-05').state, 'onTrack')    // 계획 0.5 · SPI 0.8
  assert.equal(scheduleOf(t({ duration: 10, progress: 0.39 }), S, '2026-12-05').state, 'behind')
})

test('기간 25% 전에는 SPI 로 판정하지 않음 · 오늘은 빼고 지난 날로 셈', () => {
  assert.equal(scheduleOf(t({ duration: 10 }), S, '2026-12-02').state, 'onTrack')    // 지난 평일 1/8 · 진행 0
  assert.equal(scheduleOf(t({ duration: 10 }), S, '2026-12-03').state, 'behind')     // 지난 평일 2/8 = 25% · 진행 0
  assert.equal(scheduleOf(t({ duration: 2 }), S, '2026-12-01').state, 'onTrack')     // 짧은 Task 시작 첫날 아침 (시뮬레이션에서 찾음)
  assert.equal(scheduleOf(t({ duration: 2 }), S, '2026-12-02').state, 'behind')      // 다음 날도 진행 0
})

test('완료 Task 는 날짜와 상관없이 done · 진행 0 은 예상 완료일 없음', () => {
  assert.equal(scheduleOf(t({ status: 'done', progress: 0.3 }), S, '2027-01-01').state, 'done')
  assert.equal(scheduleOf(t(), S, '2026-12-04').forecastDate, null)
})

test('월 · 연 경계 날짜 계산', () => {
  assert.equal(scheduleOf(t({ start: 30, duration: 3 }), S, S).dueDate, '2027-01-02')
})

test('아주 작은 진행률 · 예상일 대신 null (날짜 범위 넘침 방지)', () => {
  const r = scheduleOf(t({ duration: 200, progress: 0.000001 }), S, '2027-03-10')
  assert.equal(r.forecastDate, null)
  assert.equal(r.state, 'behind')
})

test('isDate', () => {
  assert.ok(isDate('2026-12-10'))
  assert.ok(!isDate('2026-13-01'))
  assert.ok(!isDate('2026-02-30'))
  assert.ok(!isDate('12/10'))
})

test('frontend/src/lib/schedule.js 와 같은 파일', () => {
  const a = readFileSync(new URL('../src/domain/schedule.js', import.meta.url), 'utf8')
  const b = readFileSync(new URL('../../frontend/src/lib/schedule.js', import.meta.url), 'utf8')
  assert.equal(a, b)
})

// ---------------------------------------------------------------- 선후 관계 · 예측 · 주경로
import { forecastProject, planReschedule, topoOrder } from '../src/domain/schedule.js'

// A(완료) → B(진행 25%) → C(대기) · D 는 독립 · 오늘 12/5
const chain = () => [
  { id: 'A', title: 'A', status: 'done', start: 0, duration: 3, progress: 1, dependsOn: [] },
  { id: 'B', title: 'B', status: 'doing', start: 3, duration: 4, progress: 0.25, dependsOn: ['A'] },
  { id: 'C', title: 'C', status: 'todo', start: 7, duration: 2, progress: 0, dependsOn: ['B'] },
  { id: 'D', title: 'D', status: 'todo', start: 5, duration: 2, progress: 0, dependsOn: [] },
]

test('예측 · 선행이 늦으면 후행도 밀림 · 프로젝트 예상 종료', () => {
  const r = forecastProject(chain(), S, '2026-12-05')
  const by = Object.fromEntries(r.tasks.map((x) => [x.id, x]))
  assert.equal(by.B.projectedEnd, '2026-12-09')          // 평일 1일(금)에 25% → 평일 4일 (금 · 월 · 화 · 수)
  assert.equal(by.C.projectedStart, '2026-12-10')        // B 끝난 다음 날
  assert.equal(by.C.projectedEnd, '2026-12-11')
  assert.equal(by.C.slipDays, 2)
  assert.equal(r.plannedEnd, '2026-12-09')
  assert.equal(r.projectedEnd, '2026-12-11')
  assert.equal(r.slipDays, 2)
  assert.deepEqual(by.C.blockedBy, ['B'])
})

test('주경로 · 여유(float) · 완료 Task 는 제외', () => {
  const r = forecastProject(chain(), S, '2026-12-05')
  const by = Object.fromEntries(r.tasks.map((x) => [x.id, x]))
  assert.deepEqual(r.criticalPath, ['B', 'C'])
  assert.equal(by.B.float, 0)
  assert.equal(by.D.float, 4)
  assert.equal(by.A.critical, false)
})

test('계획상 충돌 · 선행 마감 전에 시작하도록 잡힘', () => {
  const ts = chain(); ts[1].start = 2                     // B 가 A 마감일(12/3)에 시작
  const by = Object.fromEntries(forecastProject(ts, S, '2026-12-05').tasks.map((x) => [x.id, x]))
  assert.deepEqual(by.B.conflicts, ['A'])
})

test('시작일이 지났는데 시작 안 한 Task 는 오늘부터로 예측', () => {
  const by = Object.fromEntries(forecastProject(chain(), S, '2026-12-07').tasks.map((x) => [x.id, x]))
  assert.equal(by.D.projectedStart, '2026-12-07')        // 계획 12/6 시작인데 아직 대기
})

test('순환이 있어도 멈추지 않음', () => {
  const ts = [{ id: 'X', dependsOn: ['Y'] }, { id: 'Y', dependsOn: ['X'] }, { id: 'Z', dependsOn: [] }]
  assert.deepEqual(topoOrder(ts).map((t) => t.id), ['Z', 'X', 'Y'])
})

test('연쇄 조정 · B 기간 +3일 → C 가 뒤로 밀림 · D 는 그대로', () => {
  const r = planReschedule(chain(), [{ taskId: 'B', duration: 7 }])
  assert.deepEqual(r.moves.map((m) => [m.taskId, m.cause, m.to.start]), [['B', 'requested', 3], ['C', 'pushed', 10]])
})

test('연쇄 조정 · 변경 없이 부르면 기존 충돌만 해소 · 완료 Task 는 못 옮김', () => {
  const ts = chain(); ts[2].start = 5                     // C 가 B 끝나기 전 시작 (충돌)
  assert.deepEqual(planReschedule(ts, []).moves.map((m) => [m.taskId, m.to.start]), [['C', 7]])
  assert.throws(() => planReschedule(chain(), [{ taskId: 'A', start: 4 }]), /완료된 Task/)
})

test('연쇄 조정 · 요청한 시작일이 선행보다 빠르면 경고와 함께 밀림', () => {
  const r = planReschedule(chain(), [{ taskId: 'C', start: 2 }])
  assert.equal(r.moves.length, 0)                         // 7 로 다시 밀려 제자리
  assert.match(r.warnings[0].reason, /선행/)
})

test('v3 · 미래 시작인 진행 중 Task 는 예상 종료가 예상 시작보다 앞서지 않음', () => {
  const f = forecastProject([{ id: 'a', title: 'A', status: 'doing', start: 20, duration: 4, progress: 0.1, dependsOn: [] }], '2026-12-01', '2026-12-10')
  assert.ok(f.tasks[0].projectedEnd >= f.tasks[0].projectedStart)
})

test('v3 · 완료 Task 는 오늘까지는 끝난 것으로 봄 (계획 종료가 미래여도)', () => {
  const f = forecastProject([
    { id: 'a', title: 'A', status: 'done', start: 0, duration: 20, progress: 1, dependsOn: [] },
    { id: 'b', title: 'B', status: 'todo', start: 20, duration: 2, progress: 0, dependsOn: ['a'] },
  ], '2026-12-01', '2026-12-10')
  assert.equal(f.tasks.find((t) => t.id === 'a').projectedEnd, '2026-12-10')
})

test('v3 · reschedule 같은 Task 두 번 · 밀린 진행 중 Task 경고', () => {
  const ts = [
    { id: 'a', title: 'A', status: 'todo', start: 0, duration: 2, progress: 0, dependsOn: [] },
    { id: 'b', title: 'B', status: 'doing', start: 2, duration: 2, progress: 0.5, dependsOn: ['a'] },
  ]
  assert.throws(() => planReschedule(ts, [{ taskId: 'a', duration: 3 }, { taskId: 'a', duration: 4 }]))
  assert.ok(planReschedule(ts, [{ taskId: 'a', duration: 4 }]).warnings.some((w) => w.taskId === 'b'))
})

test('완료를 다시 연 Task (진행률 100% · status doing) 도 마감 지나면 overdue', () => {
  assert.equal(scheduleOf({ status: 'doing', progress: 1, start: 0, duration: 3 }, '2026-12-01', '2026-12-10').state, 'overdue')
})

test('실제 완료일이 있으면 그날 끝난 것으로 예측 (일찍 끝내면 진행 중 후행의 대기가 사라짐)', () => {
  const f = forecastProject([
    { id: 'a', title: 'A', status: 'done', start: 0, duration: 20, progress: 1, completedAt: new Date('2026-12-05T12:00:00').getTime(), dependsOn: [] },
  ], '2026-12-01', '2026-12-10')
  assert.equal(f.tasks[0].projectedEnd, '2026-12-05')
})

import { simulateProject } from '../src/domain/schedule.js'
test('확률 예측 · P50 ≤ P85 · 같은 데이터면 같은 결과 · 먼 목표일은 확률 1', () => {
  const ts = [
    { id: 'a', title: 'A', status: 'doing', start: 0, duration: 10, progress: 0.5, dependsOn: [] },
    { id: 'b', title: 'B', status: 'todo', start: 10, duration: 5, progress: 0, dependsOn: ['a'] },
  ]
  const r = simulateProject(ts, '2026-12-01', '2026-12-06', { targetDate: '2027-12-31' })
  assert.ok(r.p50End <= r.p85End)
  assert.equal(r.onTimeChance, 1)
  assert.deepEqual(r, simulateProject(ts, '2026-12-01', '2026-12-06', { targetDate: '2027-12-31' }))
  assert.equal(simulateProject(ts, '2026-12-01', '2026-12-06', { targetDate: '2026-12-01' }).onTimeChance, 0)
})

import { forecastProject as fp } from '../src/domain/schedule.js'
test('기준선 · 중간 Task 만 밀리면 프로젝트 계획 지연 0 · 밀린 Task 수로 보임 · 마지막이 밀리면 +N', () => {
  const base = [
    { id: 'a', title: 'A', status: 'todo', start: 0, duration: 9, baselineStart: 0, baselineDuration: 6, progress: 0, dependsOn: [] },
    { id: 'b', title: 'B', status: 'todo', start: 9, duration: 3, baselineStart: 6, baselineDuration: 3, progress: 0, dependsOn: ['a'] },
    { id: 'c', title: 'C', status: 'todo', start: 0, duration: 20, baselineStart: 0, baselineDuration: 20, progress: 0, dependsOn: [] },
  ]
  const f = fp(base, '2026-12-01', '2026-11-30')
  assert.equal(f.baselinePlanSlipDays, 0)
  assert.equal(f.baselineSlippedTasks, 2)
  const g = fp(base.slice(0, 2), '2026-12-01', '2026-11-30')
  assert.equal(g.baselinePlanSlipDays, 3)
  assert.equal(g.baselineSlipDays, 3)
  assert.equal(fp(base.map((t) => ({ ...t, baselineStart: null })), '2026-12-01', '2026-11-30').baselinePlanSlipDays, null)
})

test('확률 예측 · pace = 완료 Task 실제/계획 평균 배율 · 완료 없으면 null', () => {
  const at = (d) => new Date(`${d}T12:00:00`).getTime()
  const ts = [
    { id: 'a', title: 'A', status: 'done', start: 0, duration: 4, progress: 1, completedAt: at('2026-12-05'), dependsOn: [] },   // 5/4
    { id: 'b', title: 'B', status: 'done', start: 0, duration: 2, progress: 1, completedAt: at('2026-12-03'), dependsOn: [] },   // 3/2
    { id: 'c', title: 'C', status: 'todo', start: 5, duration: 5, progress: 0, dependsOn: ['a'] },
  ]
  assert.equal(simulateProject(ts, '2026-12-01', '2026-12-06').pace, 1.38)
  assert.equal(simulateProject(ts.slice(2), '2026-12-01', '2026-12-06').pace, null)
})

// 임시 DB · digest resolved 는 지금 상태 · workload loginId
test('digest resolved = 지금 상태(done) + 어제 상태 · workload 에 loginId', async () => {
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), 'pm-digest-')), 'pm.db')
  const { seedIfEmpty, get, run } = await import('../src/core/db.js')
  const { dailyDigest, updateTask, workload } = await import('../src/services/index.js')
  seedIfEmpty()
  const t = get("SELECT id, title, project_id AS projectId FROM tasks WHERE status != 'done' LIMIT 1")
  run('INSERT OR REPLACE INTO schedule_snapshots VALUES (?,?,?,?)', '2026-12-09', t.projectId,
    JSON.stringify({ projectedEnd: null, delayed: [{ id: t.id, title: t.title, state: 'overdue', daysLate: 2, stale: true }] }), Date.now())
  updateTask(t.id, { status: 'done' }, 'u1')
  const d = dailyDigest({ projectId: t.projectId, today: '2026-12-10' })[0]
  assert.equal(d.since, '2026-12-09')
  const r = d.resolved.find((x) => x.id === t.id)
  assert.equal(r.state, 'done')
  assert.equal(r.stale, false)
  assert.equal(r.daysLate, 0)
  assert.equal(r.previousState, 'overdue')
  assert.equal(r.resolution, 'done')
  assert.ok(workload().every((w) => typeof w.loginId === 'string' && w.loginId))
})

// ---------------------------------------------------------------- 시뮬레이션 스프린트 2 결함 (friction.md 01-21 · 01-25)
const atNoon = (d) => new Date(`${d}T12:00:00`).getTime()
// A 계획 12/1~12/3 인데 12/8 완료 → B(계획 12/4~12/13)는 12/9 에야 시작 · 하루 일해 10%
const late = () => [
  { id: 'A', title: 'A', status: 'done', start: 0, duration: 3, progress: 1, completedAt: atNoon('2026-12-08'), dependsOn: [] },
  { id: 'B', title: 'B', status: 'doing', start: 3, duration: 10, progress: 0.1, dependsOn: ['A'] },
  { id: 'C', title: 'C', status: 'todo', start: 13, duration: 2, progress: 0, dependsOn: ['B'] },
]

test('결함1 · 선행이 늦게 끝나면 속도는 선행 완료 다음 날부터 · 계획 대비 늦음은 그대로 보임', () => {
  const ts = late(), byId = new Map(ts.map((t) => [t.id, t]))
  const s = scheduleOf(ts[1], S, '2026-12-09', byId)
  assert.equal(s.effectiveStart, '2026-12-09')
  assert.equal(s.startDelayDays, 5)
  assert.equal(s.state, 'onTrack')                      // 하루에 10% 는 느린 게 아님
  assert.equal(s.forecastDate, '2026-12-18')            // 실효 시작 + 10일
  assert.equal(s.forecastLateDays, 5)                   // 계획 마감(12/13) 대비 5일 늦음은 숨기지 않음
  assert.equal(scheduleOf(ts[1], S, '2026-12-09').forecastDate, '2027-01-07')   // byId 없으면 계획 시작일부터 셈 (평일 4일에 10%)
  const by = Object.fromEntries(forecastProject(ts, S, '2026-12-09').tasks.map((x) => [x.id, x]))
  assert.equal(by.B.projectedStart, '2026-12-09')
  assert.equal(by.B.projectedEnd, '2026-12-18')
  assert.equal(by.B.startDelayDays, 5)
})

test('결함2 · 선행 미완료로 못 시작한 Task 는 behind/overdue 대신 waiting · 계획 판정은 plannedState', () => {
  const ts = [
    { id: 'A', title: 'A', status: 'doing', start: 0, duration: 4, progress: 0.2, dependsOn: [] },
    { id: 'B', title: 'B', status: 'todo', start: 4, duration: 2, progress: 0, dependsOn: ['A'] },
  ]
  const byId = new Map(ts.map((t) => [t.id, t]))
  const s = scheduleOf(ts[1], S, '2026-12-06', byId)
  assert.equal(s.state, 'waiting')
  assert.equal(s.plannedState, 'behind')
  assert.deepEqual(s.waitingFor, ['A'])
  const o = scheduleOf(ts[1], S, '2026-12-09', byId)
  assert.equal(o.state, 'waiting')
  assert.equal(o.plannedState, 'overdue')
  assert.equal(o.daysLate, 3)
  assert.equal(scheduleOf(ts[0], S, '2026-12-06', byId).state, 'overdue')   // 원인인 선행은 그대로 지연
  assert.equal(scheduleOf(ts[1], S, '2026-12-03', byId).state, 'notStarted')
  assert.equal(scheduleOf(ts[1], S, '2026-12-06').state, 'behind')          // byId 없으면 예전대로
})

test('결함3 · 진행률 20% 미만은 속도 외삽을 계획 남은 기간과 섞음 · 10% 차이로 예상일이 크게 안 흔들림', () => {
  const f = (progress) => scheduleOf(t({ duration: 10, progress }), S, '2026-12-05').forecastDate
  assert.equal(f(0.1), '2027-01-05')     // 평일로 순수 외삽이면 40일 · 계획이면 12일 · 반반 → 26일
  assert.equal(f(0.2), '2026-12-28')     // 20% 이상은 순수 외삽 (평일 4일에 20% → 평일 20일)
  assert.equal(f(0), null)
})

test('결함4 · 확률 예측의 실제 기간도 실효 시작일부터 (선행 대기를 느림으로 세지 않음)', () => {
  const ts = [
    { id: 'A', title: 'A', status: 'done', start: 0, duration: 2, progress: 1, completedAt: atNoon('2026-12-04'), dependsOn: [] },    // 4/2
    { id: 'B', title: 'B', status: 'done', start: 2, duration: 2, progress: 1, completedAt: atNoon('2026-12-06'), dependsOn: ['A'] },  // 12/5 시작 → 2/2
  ]
  assert.equal(simulateProject(ts, S, '2026-12-07').pace, 1.5)
})

// ---------------------------------------------------------------- 시뮬레이션 스프린트 3 · 4 결함 (friction.md 01-18 · 02-15 · 02-22 · 02-10 · 02-19 · 02-26)
import { addWorkdays, diffDays, workdaysBetween } from '../src/domain/schedule.js'
test('평일 헬퍼 · 주말 건너뜀 · 주말에 시작해도 다음 평일부터', () => {
  assert.equal(workdaysBetween('2026-12-04', '2026-12-07'), 2)    // 금~월
  assert.equal(workdaysBetween('2026-12-05', '2026-12-06'), 0)    // 토~일
  assert.equal(workdaysBetween('2026-12-01', '2026-12-31'), 23)
  assert.equal(workdaysBetween('2026-12-07', '2026-12-06'), 0)
  assert.equal(addWorkdays('2026-12-04', 2), '2026-12-07')
  assert.equal(addWorkdays('2026-12-05', 1), '2026-12-07')
  assert.equal(addWorkdays('2026-12-07', 11), '2026-12-21')
})

test('결함5 · 금요일까지 하루 10% · 월요일 아침 조회해도 예상 종료가 금요일과 같음 (주말 · 오늘 미반영 진행을 속도에 안 셈)', () => {
  // 12/7(월) 시작 · 14일(평일 10일) · 금요일 낮에 50%
  const task = { id: 'A', title: 'A', status: 'doing', start: 6, duration: 14, progress: 0.5, progressUpdatedAt: atNoon('2026-12-11'), dependsOn: [] }
  const end = (d) => forecastProject([task], S, d).projectedEnd
  assert.equal(end('2026-12-11'), '2026-12-18')
  for (const d of ['2026-12-12', '2026-12-13', '2026-12-14']) assert.equal(end(d), '2026-12-18')
  assert.equal(scheduleOf(task, S, '2026-12-14').state, 'onTrack')
  assert.equal(end('2026-12-15'), '2026-12-22')                  // 화요일에도 그대로면 그때부터 느려진 것 (평일 6일에 50%)
})

test('확률 예측 · daysToCut = 목표일까지 줄여야 할 일수 · 목표 없으면 null', () => {
  const ts = chain()
  const c = simulateProject(ts, S, '2026-12-05', { targetDate: '2026-12-08' })
  assert.equal(c.daysToCutP50, diffDays('2026-12-08', c.p50End))
  assert.equal(c.daysToCutP85, diffDays('2026-12-08', c.p85End))
  assert.ok(c.daysToCutP85 >= c.daysToCutP50 && c.daysToCutP50 > 0)
  assert.equal(simulateProject(ts, S, '2026-12-05', { targetDate: '2027-06-01' }).daysToCutP85, 0)
  assert.equal(simulateProject(ts, S, '2026-12-05').daysToCutP50, null)
})

test('digest · 막힘 메모를 지운 진행 중 Task 는 blockerChanged · resolved 는 done 과 recovered 를 구분', async () => {
  const { get, run } = await import('../src/core/db.js')
  const { dailyDigest, listDelayed, updateTask } = await import('../src/services/index.js')
  const pid = get("SELECT project_id AS p FROM tasks WHERE status = 'doing' LIMIT 1").p
  const delayed = new Set(listDelayed({ projectId: pid, today: '2026-12-10' }).map((d) => d.id))
  const t = get("SELECT id, title FROM tasks WHERE status = 'doing' AND project_id = ? AND id NOT IN (SELECT value FROM json_each(?)) LIMIT 1", pid, JSON.stringify([...delayed]))
  updateTask(t.id, { blocker: '병가' }, 'u1')
  run('INSERT OR REPLACE INTO schedule_snapshots VALUES (?,?,?,?)', '2026-12-09', pid,
    JSON.stringify({ projectedEnd: null, delayed: [{ id: t.id, title: t.title, state: 'onTrack', daysLate: 0, stale: true }], blockers: { [t.id]: '병가' } }), Date.now())
  updateTask(t.id, { blocker: '' }, 'u1')
  const d = dailyDigest({ projectId: pid, today: '2026-12-10' })[0]
  const r = d.resolved.find((x) => x.id === t.id)
  assert.equal(r.resolution, 'recovered')
  assert.notEqual(r.state, 'done')
  assert.deepEqual(d.blockerChanged.find((x) => x.id === t.id), { id: t.id, title: t.title, state: r.state, blocker: null, previousBlocker: '병가' })
  run('INSERT OR REPLACE INTO schedule_snapshots VALUES (?,?,?,?)', '2026-12-09', pid, JSON.stringify({ projectedEnd: null, delayed: [] }), Date.now())
  assert.deepEqual(dailyDigest({ projectId: pid, today: '2026-12-10' })[0].blockerChanged, [])   // 예전 스냅샷 (blockers 없음)
})

// ---------------------------------------------------------------- 시뮬레이션 스프린트 5 · 6 결함 (friction.md 03-05 · 03-09 · 03-23 · 03-30)
test('결함 03-09 · 담당자가 바빠 늦게 착수 → 속도는 실제 착수일(startedAt)부터 · 계획보다 이른 착수는 계획 시작 그대로', () => {
  const b = { id: 'B', title: 'B', status: 'doing', start: 0, duration: 10, progress: 0.15, startedAt: atNoon('2026-12-08'), dependsOn: [] }
  const s = scheduleOf(b, S, '2026-12-09')
  assert.equal(s.effectiveStart, '2026-12-08')
  assert.equal(s.startDelayDays, 7)
  assert.equal(s.dueDate, '2026-12-10')                  // 마감은 계획 그대로
  assert.equal(s.forecastDate, scheduleOf({ ...b, start: 7 }, S, '2026-12-09').forecastDate)   // 계획 시작을 착수일로 옮긴 것과 같은 속도
  assert.equal(scheduleOf({ ...b, startedAt: null }, S, '2026-12-09').effectiveStart, '2026-12-01')
  assert.equal(scheduleOf({ ...b, start: 5, startedAt: atNoon('2026-12-02') }, S, '2026-12-09').effectiveStart, '2026-12-06')
  assert.equal(forecastProject([b], S, '2026-12-09').tasks[0].projectedStart, '2026-12-08')
})

test('결함 03-23 · 03-30 · 진행 중인데 실효 시작일이 오늘보다 뒤 (계획 시작이 밀림) → notStarted 아님', () => {
  const u = { id: 'U', title: 'UAT', status: 'doing', start: 10, duration: 5, progress: 0.25, dependsOn: [] }
  assert.equal(scheduleOf(u, S, '2026-12-05').state, 'onTrack')
  assert.equal(scheduleOf({ ...u, progress: 0 }, S, '2026-12-05').state, 'onTrack')
  assert.equal(scheduleOf({ ...u, status: 'todo', progress: 0 }, S, '2026-12-05').state, 'notStarted')
  assert.equal(forecastProject([u], S, '2026-12-05').tasks[0].state, 'onTrack')
})

test('결함 03-05 · 보류(hold) Task 는 예측 · 확률에서 빠지고 후행을 막지 않음', () => {
  const ts = [
    { id: 'A', title: 'A', status: 'todo', start: 0, duration: 3, progress: 0, dependsOn: [] },
    { id: 'V', title: '[v1.1]', status: 'hold', start: 20, duration: 10, progress: 0, dependsOn: ['A'] },
    { id: 'B', title: 'B', status: 'todo', start: 3, duration: 2, progress: 0, dependsOn: ['V'] },
  ]
  const f = forecastProject(ts, S, '2026-11-30')
  assert.equal(f.plannedEnd, '2026-12-05')
  assert.deepEqual(f.tasks.map((x) => x.id), ['A', 'B'])
  assert.deepEqual(f.tasks[1].dependsOn, [])
  assert.equal(simulateProject(ts, S, '2026-11-30').runs, 500)
  const byId = new Map(ts.map((t) => [t.id, t]))
  assert.equal(scheduleOf(ts[1], S, '2026-12-25', byId).state, 'hold')
  assert.equal(scheduleOf(ts[2], S, '2026-12-05', byId).state, scheduleOf(ts[2], S, '2026-12-05').state)   // 보류 선행은 waiting 을 만들지 않음 (선행 없는 것과 같음)
  assert.equal(scheduleOf({ ...ts[2], dependsOn: ['A'] }, S, '2026-12-05', byId).state, 'waiting')
})

test('started_at 기록 · 처음 doing · 진행률 > 0 · todo 로 돌려도 남김 · hold 는 진행률 · 지연 · 업무량에서 빠짐', async () => {
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  process.env.DB_PATH ??= join(mkdtempSync(join(tmpdir(), 'pm-hold-')), 'pm.db')
  const { seedIfEmpty, get } = await import('../src/core/db.js')
  const { createTask, getProject, getTask, listDelayed, updateTask, workload } = await import('../src/services/index.js')
  seedIfEmpty()
  const pid = get('SELECT id FROM projects LIMIT 1').id
  const t = createTask({ projectId: pid, title: '착수 기록', start: 0, duration: 2 })
  assert.equal(t.startedAt, null)
  updateTask(t.id, { progress: 0.1 })
  const at = getTask(t.id).startedAt
  assert.ok(at)
  updateTask(t.id, { status: 'todo', progress: 0 })
  updateTask(t.id, { status: 'doing' })
  assert.equal(getTask(t.id).startedAt, at)              // 다시 착수해도 처음 시각 그대로
  assert.ok(createTask({ projectId: pid, title: '바로 진행', status: 'doing' }).startedAt)
  const before = getProject(pid).progress
  updateTask(t.id, { status: 'hold' })
  assert.equal(getTask(t.id).status, 'hold')
  assert.notEqual(getProject(pid).progress, before)       // 분모에서 빠짐
  assert.ok(!listDelayed({ projectId: pid, today: '2030-01-01' }).some((x) => x.id === t.id))
  assert.throws(() => updateTask(t.id, { status: 'paused' }), /status/)
  assert.ok(workload().length)
})

test('예전 DB (status CHECK 에 hold 없음 · started_at 없음) 도 열면 hold 를 저장할 수 있음', async () => {
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { DatabaseSync } = await import('node:sqlite')
  const { execFileSync } = await import('node:child_process')
  const file = join(mkdtempSync(join(tmpdir(), 'pm-old-')), 'pm.db')
  const old = new DatabaseSync(file)
  old.exec(`CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '#2F6FEB', status TEXT NOT NULL DEFAULT '대기', start_date TEXT NOT NULL);
    CREATE TABLE tasks (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','review','done')), assignee TEXT, start INTEGER NOT NULL DEFAULT 0, duration INTEGER NOT NULL DEFAULT 3,
      progress REAL NOT NULL DEFAULT 0, created_by TEXT NOT NULL DEFAULT 'user', is_new INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
    CREATE TABLE task_deps (task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, depends_on TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, PRIMARY KEY (task_id, depends_on));
    INSERT INTO projects (id, name, start_date) VALUES ('p', 'P', '2026-12-01');
    INSERT INTO tasks (id, project_id, title, created_at) VALUES ('a', 'p', 'A', 1), ('b', 'p', 'B', 1);
    INSERT INTO task_deps VALUES ('b', 'a');`)
  old.close()
  const out = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e',
    `const { run, all } = await import(${JSON.stringify(new URL('../src/core/db.js', import.meta.url).href)}); run("UPDATE tasks SET status = 'hold' WHERE id = 'a'"); console.log(JSON.stringify(all('SELECT t.id, t.status, t.started_at, d.depends_on FROM tasks t LEFT JOIN task_deps d ON d.task_id = t.id ORDER BY t.id')))`],
    { env: { ...process.env, DB_PATH: file } }).toString()
  assert.deepEqual(JSON.parse(out), [{ id: 'a', status: 'hold', started_at: null, depends_on: null }, { id: 'b', status: 'todo', started_at: null, depends_on: 'a' }])
})

test('400 응답에 틀린 필드 (friction 03-23 · status 자리에 메모)', async () => {
  const { check } = await import('../src/services/index.js')
  assert.throws(() => check(false, `status 는 todo · doing 중 하나입니다`), (e) => e.status === 400 && e.field === 'status')
  assert.throws(() => check(false, 'assignee: 뷰어는 담당자가 될 수 없습니다', 'assignee'), (e) => e.field === 'assignee')
  assert.throws(() => check(false, '새 비밀번호가 현재 비밀번호와 같습니다'), (e) => e.field === undefined)
})
