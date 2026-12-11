// API 점검 · 서버 실행 중에 npm run smoke · API_SPEC.md 의 25개 API를 차례로 호출
// 데이터를 바꾸므로 끝나면 npm run reset 으로 초기화 권장
const BASE = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api`
let pass = 0, fail = 0

async function call(method, path, { token, body, expect = 200 } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  const ok = res.status === expect
  ok ? pass++ : fail++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${res.status} ${method.padEnd(6)} ${path}${ok ? '' : `  (기대 ${expect}) ${text.slice(0, 160)}`}`)
  return data
}
const assert = (cond, label) => { cond ? pass++ : fail++; console.log(`${cond ? 'OK  ' : 'FAIL'}     ${label}`) }

// 인증
await call('POST', '/auth/login', { body: { loginId: 'admin', password: 'wrong' }, expect: 401 })
await call('POST', '/auth/login', { body: { loginId: 'admin' }, expect: 400 })
await call('POST', '/auth/login', { body: '{bad json', expect: 400 })
const { token: admin } = await call('POST', '/auth/login', { body: { loginId: 'admin', password: 'admin1234' } })
const { token: viewer } = await call('POST', '/auth/login', { body: { loginId: 'viewer', password: 'viewer1234' } })
const { token: dev2 } = await call('POST', '/auth/login', { body: { loginId: 'dev2', password: 'dev1234' } })
const me = await call('GET', '/auth/me', { token: admin })
assert(me.role === 'admin' && !('password' in me) && !('password_hash' in me), '내 정보에 비밀번호 없음')
await call('GET', '/projects', { expect: 401 })

// 프로젝트
const ps = await call('GET', '/projects', { token: admin })
assert(ps.length >= 4 && typeof ps[0].progress === 'number' && typeof ps[0].taskCount === 'number', '목록에 progress · taskCount')
const dev2Ps = await call('GET', '/projects', { token: dev2 })
assert(dev2Ps.every((p) => p.id === 'p2'), 'dev2 는 접근 권한 있는 프로젝트만')
await call('POST', '/projects', { token: viewer, body: { name: 'X' }, expect: 403 })
await call('POST', '/projects', { token: admin, body: {}, expect: 400 })
const np = await call('POST', '/projects', { token: admin, body: { name: '점검 프로젝트', color: '#7C5CFF', startDate: '2026-12-08' }, expect: 201 })
assert(np.status === '대기' && np.progress === 0 && np.members.includes(me.id), '새 프로젝트 기본값 · 만든 사람 참여')
await call('GET', `/projects/${np.id}`, { token: admin })
await call('GET', '/projects/p1', { token: dev2, expect: 403 })
await call('GET', '/projects/nope', { token: admin, expect: 404 })
await call('PATCH', `/projects/${np.id}`, { token: admin, body: { status: '진행' } })
await call('PATCH', `/projects/${np.id}`, { token: admin, body: { status: '엉뚱' }, expect: 400 })
// 수정으로 멤버가 되면 접근 권한도 생김 (시뮬레이션에서 찾음 · 관리자가 권한을 하나씩 열어야 했음)
await call('GET', `/projects/${np.id}`, { token: dev2, expect: 403 })
const dev2Id = (await call('GET', '/users', { token: admin })).find((u) => u.loginId === 'dev2').id
await call('PATCH', `/projects/${np.id}`, { token: admin, body: { members: [me.id, dev2Id] } })
await call('GET', `/projects/${np.id}`, { token: dev2 })

// Task
const all = await call('GET', '/tasks', { token: admin })
const recent = await call('GET', '/tasks?sort=recent&limit=3', { token: admin })
assert(all.length > 0 && recent.length === 3, '전체 · 최근 3개')
await call('GET', '/tasks?status=xx', { token: admin, expect: 400 })
await call('GET', '/projects/p1/tasks', { token: admin })
await call('POST', '/tasks', { token: viewer, body: { projectId: 'p1', title: 'x' }, expect: 403 })
await call('POST', '/tasks', { token: admin, body: { projectId: 'p1' }, expect: 400 })
const t = await call('POST', '/tasks', { token: admin, body: { projectId: np.id, title: '점검 Task', start: 1, duration: 2 }, expect: 201 })
assert(t.status === 'todo' && t.createdBy === 'user' && t.isNew === false, 'Task 기본값')
const t2 = await call('PATCH', `/tasks/${t.id}`, { token: admin, body: { status: 'done' } })
assert(t2.progress === 1, 'done 이면 progress = 1')
await call('PATCH', '/tasks/nope', { token: admin, body: { status: 'done' }, expect: 404 })
await call('GET', '/tasks/new', { token: admin })

// 담당자 검증 · 프로젝트 접근 권한 · 뷰어 제외 · admin 은 어디든
await call('POST', '/tasks', { token: admin, body: { projectId: 'p1', title: 'x', assignee: 'u4' }, expect: 400 })
await call('POST', '/tasks', { token: admin, body: { projectId: 'p1', title: 'x', assignee: 'u5' }, expect: 400 })
await call('PATCH', `/tasks/${t.id}`, { token: admin, body: { assignee: 'u3' }, expect: 400 })
assert((await call('PATCH', `/tasks/${t.id}`, { token: admin, body: { assignee: 'u1' } })).assignee === 'u1', 'admin 은 어느 프로젝트든 담당 가능')
assert((await call('PATCH', `/tasks/${t.id}`, { token: admin, body: { assignee: null } })).assignee === null, '담당자 비우기')

// 일정 · 지연 · 업무량
const delayed = await call('GET', '/tasks/delayed?today=2026-12-10', { token: admin })
assert(delayed.length > 0 && delayed.every((x) => ['overdue', 'behind'].includes(x.state) && x.dueDate && x.projectName), '지연 Task · state · dueDate')
assert(delayed.every((x, i) => i === 0 || delayed[i - 1].daysLate >= x.daysLate), '초과 일수 큰 순')
const dev2Delayed = await call('GET', '/tasks/delayed?today=2026-12-10', { token: dev2 })
assert(dev2Delayed.every((x) => x.projectId === 'p2'), 'dev2 는 p2 지연만')
await call('GET', '/tasks/delayed?today=2026-13-01', { token: admin, expect: 400 })
await call('GET', '/tasks/delayed?projectId=p1', { token: dev2, expect: 403 })
const wl = await call('GET', '/tasks/workload?today=2026-12-10', { token: admin })
assert(wl.length > 0 && wl.every((u) => u.role !== 'viewer' && u.busyDays <= u.windowDays && u.overlapDays <= u.busyDays), '업무량 · 뷰어 제외 · 바쁜 날 ≤ 14')
assert(delayed.some((x) => x.stale && x.staleDays >= 3), '진행 정체 Task 포함 (시드 t6 · t22)')
assert(delayed.some((x) => x.waitingOn === 'review'), '검토 대기 표시')
await call('PATCH', `/tasks/${t.id}`, { token: admin, body: { duration: 99999 }, expect: 400 })
const tp = await call('POST', '/tasks', { token: admin, body: { projectId: 'p2', title: '권한 회수 점검', assignee: 'u4' }, expect: 201 })
await call('PATCH', '/users/u4', { token: admin, body: { role: 'viewer' } })
await call('PATCH', `/tasks/${tp.id}`, { token: admin, body: { assignee: 'u4', status: 'doing' } })   // 담당자 그대로 → 다른 수정은 됨
await call('PATCH', '/users/u4', { token: admin, body: { role: 'member' } })
const fresh = await call('GET', '/tasks/delayed?today=2026-12-10', { token: admin })
assert(!fresh.some((x) => x.id === tp.id && x.stale), '대기 → 진행으로 막 옮긴 Task 는 정체 아님')
await call('DELETE', `/tasks/${tp.id}`, { token: admin, expect: 204 })

// 기준선 · 목표일 · 확률 예측 · 일일 변화
const fc0 = await call('GET', '/projects/p1/forecast?today=2026-12-10', { token: admin })
assert(fc0.chance && fc0.chance.p50End <= fc0.chance.p85End && fc0.chance.onTimeChance >= 0 && fc0.chance.onTimeChance <= 1, '확률 예측 P50 · P85 · 목표일 확률')
const dg = await call('GET', '/tasks/digest?projectId=p1', { token: admin })
assert(dg.length === 1 && dg[0].since && Array.isArray(dg[0].newlyDelayed) && Array.isArray(dg[0].resolved), '어제 대비 변화 (서버 시작 때 어제 기록 생성)')
await call('GET', '/tasks/digest?projectId=p1', { token: dev2, expect: 403 })
assert((await call('GET', '/tasks/digest', { token: dev2 })).every((d) => d.projectId !== 'p1'), '변화 요약도 볼 수 있는 프로젝트만')
const fb = await call('GET', '/projects/p1/forecast?today=2026-12-10', { token: admin })
assert(fb.targetDate === '2026-12-20' && fb.baselineEnd && fb.daysToTarget < 0 && fb.daysToTarget === Math.round((Date.parse(fb.targetDate) - Date.parse(fb.projectedEnd)) / 86400000) && fb.tasks.find((x) => x.id === 't6').baselineSlipDays > fb.tasks.find((x) => x.id === 't6').slipDays, '목표일 대비 · 기준선 대비 (t6 은 한 번 늘어난 Task)')
// 보류(hold) · 예측 · 진행률에서 빠지고 착수 기록(startedAt)은 남음 · 400 에 field
const hv = await call('POST', '/tasks', { token: admin, body: { projectId: 'p1', title: '[v1.1] 보류 점검', start: 60, duration: 20 }, expect: 201 })
const p1Before = await call('GET', '/projects/p1', { token: admin })
assert((await call('PATCH', `/tasks/${hv.id}`, { token: admin, body: { status: 'hold' } })).status === 'hold', '보류로 바꿈')
const fh = await call('GET', '/projects/p1/forecast?today=2026-12-10', { token: admin })
assert(!fh.tasks.some((x) => x.id === hv.id) && fh.plannedEnd === fb.plannedEnd, '보류 Task 는 예측 · 계획 종료에서 빠짐')
assert((await call('GET', '/projects/p1', { token: admin })).taskCount === p1Before.taskCount, 'taskCount 는 보류 포함')
assert((await call('PATCH', `/tasks/${hv.id}`, { token: admin, body: { status: 'doing' } })).startedAt > 0, '착수 시각 startedAt 기록')
const bad = await call('PATCH', `/tasks/${hv.id}`, { token: admin, body: { status: '상대사 회신 대기' }, expect: 400 })
assert(bad?.field === 'status', '400 응답에 틀린 필드 (field)')
await call('DELETE', `/tasks/${hv.id}`, { token: admin, expect: 204 })
await call('PATCH', '/projects/p1', { token: admin, body: { targetDate: '2026-13-01' }, expect: 400 })
// 퍼징에서 찾은 것 · 9999-12-31 은 날짜 계산이 넘쳐 예측 전체가 500 · 문자열 아닌 값은 DB 오류 500
await call('PATCH', '/projects/p1', { token: admin, body: { startDate: '9999-12-31' }, expect: 400 })
await call('POST', '/projects', { token: admin, body: { name: 'X', description: [] }, expect: 400 })
await call('POST', '/projects', { token: admin, body: { name: 'X', members: 1 }, expect: 400 })
await call('PATCH', '/tasks/t4', { token: admin, body: { assignee: { a: 1 } }, expect: 400 })
await call('GET', '/projects/p1/forecast', { token: admin })
// 시작일을 옮겨도 Task 실제 날짜는 그대로 (오프셋 보정) · Task 보다 늦게 옮기면 거절
{
  const p1 = await call('GET', '/projects/p1', { token: admin })
  const t4 = (await call('GET', '/tasks', { token: admin })).find((t) => t.id === 't4')
  const earlier = new Date(Date.parse(p1.startDate) - 2 * 86400000).toISOString().slice(0, 10)
  await call('PATCH', '/projects/p1', { token: admin, body: { startDate: earlier } })
  const t4b = (await call('GET', '/tasks', { token: admin })).find((t) => t.id === 't4')
  assert(t4b.start === t4.start + 2 && t4b.baselineStart === t4.baselineStart + 2, '시작일 이동 시 Task 오프셋 보정')
  await call('PATCH', '/projects/p1', { token: admin, body: { startDate: p1.startDate } })
  await call('PATCH', '/projects/p1', { token: admin, body: { startDate: '2027-06-01' }, expect: 400 })
}
await call('POST', '/projects/p1/baseline', { token: viewer, expect: 403 })
assert((await call('PATCH', '/projects/p2', { token: admin, body: { targetDate: null } })).targetDate === null, '목표일 지우기')

// 막힘 메모 · 실제 완료일
assert((await call('GET', '/tasks/delayed?today=2026-12-10', { token: admin })).find((x) => x.id === 't22')?.blocker?.includes('라벨'), '시드 막힘 메모가 지연 목록에')
await call('PATCH', '/tasks/t6', { token: admin, body: { blocker: 'x'.repeat(501) }, expect: 400 })
assert((await call('PATCH', '/tasks/t6', { token: admin, body: { blocker: ' 디자인 시안 대기 ' } })).blocker === '디자인 시안 대기', '막힘 메모 저장 (공백 정리)')
const done6 = await call('PATCH', '/tasks/t6', { token: admin, body: { status: 'done' } })
assert(done6.completedAt > 0 && done6.blocker === null, '완료 → 완료 시각 · 막힘 메모 지움')
assert((await call('PATCH', '/tasks/t6', { token: admin, body: { status: 'doing' } })).completedAt === null, '다시 열면 완료 시각 지움')
assert((await call('PATCH', '/tasks/t6', { token: admin, body: { blocker: '' } })).blocker === null, '빈 메모 = 지움')

// 선후 관계 · 예측 · 연쇄 조정
const dl3 = await call('GET', '/tasks/delayed?today=2026-12-10', { token: admin })
// 선행을 기다리는 Task 는 지연 목록에서 빠지고 원인인 선행만 남음 (시뮬레이션 스프린트 2 에서 찾음)
assert(!dl3.some((x) => x.id === 't23') && dl3.some((x) => x.id === 't22'), '선행 대기 Task 는 빠지고 원인 선행만')
const p1t = await call('GET', '/projects/p1/tasks', { token: admin })
assert(p1t.find((x) => x.id === 't4').dependsOn.join() === 't3', 'Task 응답에 dependsOn')
await call('PATCH', '/tasks/t3', { token: admin, body: { dependsOn: ['t4'] }, expect: 400 })        // t4 → t3 이 있어 순환
await call('PATCH', '/tasks/t1', { token: admin, body: { dependsOn: ['t20'] }, expect: 400 })       // 다른 프로젝트
await call('PATCH', '/tasks/t1', { token: admin, body: { dependsOn: ['t1'] }, expect: 400 })        // 자기 자신
const fc = await call('GET', '/projects/p1/forecast?today=2026-12-10', { token: admin })
assert(fc.criticalPath.length > 0 && fc.projectedEnd >= fc.plannedEnd && fc.slipDays >= 0, '예상 종료 · 주경로')
assert(fc.tasks.find((x) => x.id === 't4').conflicts.includes('t3'), '계획상 충돌 (t4 가 t3 마감일에 시작)')
await call('GET', '/projects/p1/forecast', { token: dev2, expect: 403 })
const pv = await call('POST', '/projects/p1/reschedule', { token: admin, body: { changes: [{ taskId: 't4', duration: 8 }] } })
assert(!pv.applied && pv.moves.some((m) => m.taskId === 't7' && m.cause === 'pushed') && pv.plannedEnd.after > pv.plannedEnd.before, '미리보기 · 후행 밀림')
assert((await call('GET', '/projects/p1/tasks', { token: admin })).find((x) => x.id === 't4').duration === 5, '미리보기는 아무것도 안 바꿈')
await call('POST', '/projects/p1/reschedule', { token: viewer, body: { changes: [] }, expect: 403 })
await call('POST', '/projects/p1/reschedule', { token: admin, body: { changes: [], apply: true, expect: 'x' }, expect: 400 })
await call('POST', '/projects/p1/reschedule', { token: admin, body: { changes: [{ taskId: 't4', duration: 6 }, { taskId: 't4', duration: 7 }] }, expect: 400 })
await call('POST', '/projects/p1/reschedule', { token: admin, body: { changes: [{ taskId: 't1', start: '2026-12-20' }] }, expect: 400 })
const ap = await call('POST', '/projects/p1/reschedule', { token: admin, body: { changes: [{ taskId: 't4', duration: 8 }], apply: true, expect: pv.moves } })
assert(ap.applied && (await call('GET', '/projects/p1/tasks', { token: admin })).find((x) => x.id === 't7').start === pv.moves.find((m) => m.taskId === 't7').to.start, '적용 · 후행 실제로 밀림')
await call('POST', '/projects/p1/reschedule', { token: admin, body: { changes: [{ taskId: 't4', duration: 9 }], apply: true, expect: pv.moves }, expect: 409 })

// 변경 이력
const h6 = await call('GET', '/tasks/t6/activity', { token: admin })
assert(h6.length >= 3 && h6[0].userName && h6.some((a) => a.detail.blocker) && h6.every((a, i) => i === 0 || h6[i - 1].id > a.id), 'Task 이력 · 이름 · 막힘 메모 · 최신순')
assert((await call('GET', '/tasks/t4/activity', { token: admin }))[0]?.action === 'reschedule.apply', '연쇄 조정 적용도 이력에')
await call('GET', '/tasks/t6/activity', { token: dev2, expect: 403 })
await call('GET', '/tasks/nope/activity', { token: admin, expect: 404 })
assert((await call('GET', '/projects/p1/activity?limit=5', { token: admin })).length === 5, '프로젝트 이력 limit')
await call('GET', '/projects/p1/activity?limit=999', { token: admin, expect: 400 })
await call('GET', '/projects/p1/activity', { token: dev2, expect: 403 })

// 문서
const tree = await call('GET', '/projects/p1/docs', { token: admin })
assert(tree.some((g) => g.folder === '설계' && g.files.some((f) => f.name === 'API.md')), '문서 트리')
await call('PUT', `/projects/${np.id}/docs`, { token: admin, body: { folder: '기획', name: '점검.md', content: '# 점검\n로그인 확인' } })
await call('PUT', `/projects/${np.id}/docs`, { token: viewer, body: { folder: '기획', name: 'x.md', content: '' }, expect: 403 })
const found = await call('GET', `/docs/search?q=${encodeURIComponent('로그인')}`, { token: admin })
assert(found.length > 0 && found[0].snippet, '문서 검색 · snippet')
await call('GET', '/docs/search', { token: admin, expect: 400 })

// 사용자 · 권한
await call('GET', '/users', { token: admin })
await call('PATCH', '/users/u4', { token: viewer, body: { role: 'manager' }, expect: 403 })
const u4 = await call('PATCH', '/users/u4', { token: admin, body: { projects: ['p1', 'p2'] } })
assert(u4.projects.join() === 'p1,p2', '프로젝트 접근 변경')
await call('PATCH', `/users/${me.id}`, { token: admin, body: { role: 'viewer' }, expect: 403 })
const email = `smoke${Date.now()}@example.com`
const inv = await call('POST', '/users/invite', { token: admin, body: { name: '점검', email, role: 'member' }, expect: 201 })
assert(inv.tempPassword && inv.projects.length === 0, '초대 · 임시 비밀번호')
await call('POST', '/users/invite', { token: admin, body: { name: '점검', email, role: 'member' }, expect: 409 })
const invLogin = await call('POST', '/auth/login', { body: { loginId: inv.loginId, password: inv.tempPassword } })
assert(invLogin.user.mustChangePassword === true, '초대 계정 · 비밀번호 변경 필요')
await call('POST', '/auth/password', { token: invLogin.token, body: { current: 'wrong', next: 'smoke test long phrase' }, expect: 401 })
await call('POST', '/auth/password', { token: invLogin.token, body: { current: inv.tempPassword, next: 'short1' }, expect: 400 })
await call('POST', '/auth/password', { token: invLogin.token, body: { current: inv.tempPassword, next: 'my password is long' }, expect: 400 })
await new Promise((ok) => setTimeout(ok, 1100))   // iat(초 단위)가 변경 시각보다 앞서게
await call('POST', '/auth/password', { token: invLogin.token, body: { current: inv.tempPassword, next: 'smoke test long phrase' }, expect: 204 })
await call('GET', '/auth/me', { token: invLogin.token, expect: 401 })
await call('POST', '/auth/login', { body: { loginId: inv.loginId, password: inv.tempPassword }, expect: 401 })
const invLogin2 = await call('POST', '/auth/login', { body: { loginId: inv.loginId, password: 'smoke test long phrase' } })
assert(invLogin2.user.mustChangePassword === false, '비밀번호 변경 후 플래그 해제')
for (let i = 0; i < 5; i++) await call('POST', '/auth/password', { token: invLogin2.token, body: { current: 'wrong', next: 'another long phrase' }, expect: 401 })
await call('POST', '/auth/password', { token: invLogin2.token, body: { current: 'smoke test long phrase', next: 'another long phrase' }, expect: 429 })

// MCP · LLM 설정
const mcp = await call('GET', '/mcp', { token: admin })
assert(mcp.tools.length === 26 && typeof mcp.running === 'boolean', 'MCP 정보')
await call('GET', '/mcp', { token: viewer, expect: 403 })
const before = await call('GET', '/settings/llm', { token: admin })
await call('PUT', '/settings/llm', { token: admin, body: { ...before, apiKey: 'sk-smoke-test-1234' } })
const masked = await call('GET', '/settings/llm', { token: admin })
assert(masked.apiKey === '••••••••1234', 'API Key 마스킹')
await call('PUT', '/settings/llm', { token: admin, body: { ...masked, temperature: 0.5 } })
assert((await call('GET', '/settings/llm', { token: admin })).apiKey === '••••••••1234', '마스킹 값 저장 시 기존 키 유지')
await call('PUT', '/settings/llm', { token: admin, body: { ...before, apiKey: '', useInAgent: false } })   // 규칙 기반으로 점검
await call('PUT', '/settings/llm', { token: admin, body: { ...before, model: 'gpt-5.4-nano' }, expect: 400 })   // Claude 모델만

// 에이전트
const chat = await call('POST', '/agent/chat', { token: admin, body: { message: "'로그인 API 개발' Task 등록해줘. 마감은 금요일", projectId: 'p1' } })
const prop = chat.proposals?.[0]
assert(prop?.id && prop.title === '로그인 API 개발' && prop.projectId === 'p1' && prop.due === '금요일', '등록 제안 (규칙 기반)')
const status = await call('POST', '/agent/chat', { token: admin, body: { message: '프로젝트 A 진행 현황 알려줘' } })
assert(/진행률/.test(status.reply), '진행 현황 답변')
const late = await call('POST', '/agent/chat', { token: admin, body: { message: '밀린 Task 알려줘' } })
assert(/일정이 밀린 Task/.test(late.reply), '지연 Task 답변 (규칙 기반)')
await call('POST', '/agent/chat', { token: admin, body: {}, expect: 400 })
await call('POST', '/agent/approve', { token: viewer, body: { id: prop.id }, expect: 403 })
await call('POST', '/agent/approve', { token: admin, body: { projectId: 'p1', title: '위조' }, expect: 400 })   // 제안 id 없이 내용만 → 거부
const made = await call('POST', '/agent/approve', { token: admin, body: { id: prop.id, title: '바꿔치기' }, expect: 201 })
assert(made.createdBy === 'agent' && made.isNew === true && made.title === '로그인 API 개발', '승인 → 저장된 제안대로 agent Task · isNew')
await call('POST', '/agent/approve', { token: admin, body: { id: prop.id }, expect: 409 })   // 한 번만
const news = await call('GET', '/tasks/new', { token: admin })
assert(news.some((x) => x.id === made.id), '새 Task 목록에 포함')

// MCP 서비스 토큰
if (process.env.MCP_TOKEN) {
  const mt = await call('POST', '/tasks', { token: process.env.MCP_TOKEN, body: { projectId: 'p1', title: 'MCP 점검' }, expect: 201 })
  assert(mt.createdBy === 'agent' && mt.isNew, 'MCP 토큰 → createdBy agent')
}

// 정리 · 삭제 · 로그아웃
await call('DELETE', `/tasks/${made.id}`, { token: admin, expect: 204 })
await call('DELETE', `/projects/${np.id}`, { token: viewer, expect: 403 })
await call('DELETE', `/projects/${np.id}`, { token: admin, expect: 204 })
await call('GET', `/projects/${np.id}/tasks`, { token: admin, expect: 404 })
await call('POST', '/auth/logout', { token: dev2, expect: 204 })
await call('GET', '/auth/me', { token: dev2, expect: 401 })
await call('GET', '/nope', { token: admin, expect: 404 })

console.log(`\n통과 ${pass} · 실패 ${fail}`)
process.exit(fail ? 1 : 0)
