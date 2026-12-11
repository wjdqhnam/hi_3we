// 목 API · http.js 와 같은 함수 모양 (Promise 반환)
// 데이터는 브라우저 localStorage 에 보관 → 새로고침해도 유지. 초기화는 resetMock()
import { seed } from './mockData'

const KEY = 'pm-mock-db-v2'   // v2 · 선후 관계(dependsOn) 추가 → 예전 저장 데이터 대신 새 시드
const clone = (v) => JSON.parse(JSON.stringify(v))

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* 저장소를 못 쓰면 메모리만 사용 */ }
  return clone(seed)
}
let db = load()
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* 무시 */ }
}
export function resetMock() {
  db = clone(seed)
  save()
}

const delay = (v, ms = 200) => new Promise((r) => setTimeout(() => r(clone(v)), ms))
const fail = (message, ms = 200) => new Promise((_, rej) => setTimeout(() => rej(new Error(message)), ms))
const uid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const publicUser = ({ password, ...u }) => u

export const dayIndex = (startDate, date = new Date()) => {
  const s = new Date(startDate + 'T00:00:00')
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((d - s) / 86400000)
}

// ---------------------------------------------------------------- 인증
export const auth = {
  logout: () => delay(null),
  changePassword(current, next) {
    const u = db.users.find((x) => x.id === sessionStorage.getItem('pm-token')?.replace('mock-token-', ''))
    if (!u || u.password !== current) return fail('현재 비밀번호가 맞지 않습니다')
    Object.assign(u, { password: next, mustChangePassword: false }); save()
    return delay(null)
  },
  login(loginId, password) {
    const u = db.users.find((x) => x.loginId === loginId && x.password === password)
    if (!u) return fail('아이디 또는 비밀번호가 맞지 않습니다')
    return delay({ token: `mock-token-${u.id}`, user: publicUser(u) }, 400)
  },
  me(token) {
    const id = token?.replace('mock-token-', '')
    const u = db.users.find((x) => x.id === id)
    return u ? delay(publicUser(u), 50) : fail('로그인이 필요합니다')
  },
}

// ---------------------------------------------------------------- 프로젝트
const withProgress = (p) => {
  const ts = db.tasks.filter((t) => t.projectId === p.id)
  const live = ts.filter((t) => t.status !== 'hold')   // 보류는 진행률 분모에서 빠짐 (backend toProject 와 같게)
  const progress = live.length ? live.reduce((a, t) => a + (t.status === 'done' ? 1 : t.progress || 0), 0) / live.length : 0
  return { ...p, progress, taskCount: ts.length }
}
export const projects = {
  list: () => delay(db.projects.map(withProgress)),
  create(input) {
    const colors = ['#2F6FEB', '#F59F00', '#12B886', '#7C5CFF', '#F03E3E']
    const p = {
      id: uid('p'), name: input.name, description: input.description || '', status: '대기',
      color: input.color || colors[db.projects.length % colors.length], members: input.members || [],
      startDate: input.startDate || new Date().toISOString().slice(0, 10),
    }
    db.projects.push(p)
    db.docs[p.id] = [{ folder: '기획', files: [] }, { folder: '설계', files: [] }]
    save()
    return delay(withProgress(p))
  },
  update(id, patch) {
    const p = db.projects.find((x) => x.id === id)
    Object.assign(p, patch); save()
    return delay(withProgress(p))
  },
  remove(id) {
    db.projects = db.projects.filter((x) => x.id !== id); db.tasks = db.tasks.filter((t) => t.projectId !== id); save()
    return delay(null)
  },
  baseline(id) {
    for (const t of db.tasks) if (t.projectId === id) Object.assign(t, { baselineStart: t.start, baselineDuration: t.duration })
    Object.assign(db.projects.find((x) => x.id === id), { baselineAt: Date.now() }); save()
    return delay({ ok: true })
  },
  activity: () => delay([]),
  reschedule: () => fail('목 데이터 모드에서는 연쇄 일정 조정을 지원하지 않습니다 (npm run dev:api)'),
}

// ---------------------------------------------------------------- Task
export const tasks = {
  list: (projectId) => delay(projectId ? db.tasks.filter((t) => t.projectId === projectId) : db.tasks),
  recent: (limit = 5) => delay([...db.tasks].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0)).slice(0, limit)),
  create(input) {
    const t = { id: uid('t'), status: 'todo', progress: 0, start: 0, duration: 3, createdBy: 'user', createdAt: Date.now(), dependsOn: [], ...input }
    db.tasks.push(t); save()
    return delay(t)
  },
  update(id, patch) {
    const t = db.tasks.find((x) => x.id === id)
    if (!t) return fail('Task를 찾을 수 없습니다')
    const wasDone = t.status === 'done'
    Object.assign(t, patch)
    // backend 와 같게 · 완료 시각 기록 · 다시 열면 지움 · 완료하면 막힘 메모 지움
    if (patch.status === 'done' && !wasDone) Object.assign(t, { progress: 1, completedAt: Date.now(), blocker: null })
    if (patch.status && patch.status !== 'done' && wasDone) t.completedAt = null
    save()
    return delay(t, 100)
  },
  remove(id) {
    db.tasks = db.tasks.filter((t) => t.id !== id); save()
    return delay(null)
  },
  digest: () => delay([]),   // 일일 기록은 서버에만 있음
  workload: () => delay([]),
  activity: () => delay([]),
}

// ---------------------------------------------------------------- 문서
export const docs = {
  tree: (projectId) => delay(db.docs[projectId] || []),
  save(projectId, folder, name, content) {
    const g = (db.docs[projectId] ||= []).find((x) => x.folder === folder)
    const f = g?.files.find((x) => x.name === name)
    if (f) f.content = content
    else g?.files.push({ name, content })
    save()
    return delay({ folder, name, content })
  },
  search(q, projectId) {
    const k = q.trim().toLowerCase()
    return delay(Object.entries(db.docs).filter(([pid]) => !projectId || pid === projectId).flatMap(([pid, gs]) =>
      gs.flatMap((g) => g.files.filter((f) => (f.name + f.content).toLowerCase().includes(k)).map((f) => ({ projectId: pid, folder: g.folder, name: f.name, snippet: f.content.slice(0, 120) })))))
  },
}

// ---------------------------------------------------------------- 사용자 · 권한
export const users = {
  list: () => delay(db.users.map(publicUser)),
  update(id, patch) {
    const u = db.users.find((x) => x.id === id)
    Object.assign(u, patch); save()
    return delay(publicUser(u), 100)
  },
  invite({ name, email, role }) {
    const tempPassword = Math.random().toString(36).slice(2, 10)
    const u = { id: uid('u'), loginId: email.split('@')[0], password: tempPassword, name, email, role, projects: [] }
    db.users.push(u); save()
    return delay({ ...publicUser(u), tempPassword })
  },
}

// ---------------------------------------------------------------- MCP · LLM 설정
export const mcp = { info: () => delay(db.mcp) }
export const llm = {
  get: () => delay({ ...db.llm, apiKey: db.llm.apiKey ? '••••••••' + db.llm.apiKey.slice(-4) : '' }),
  save(input) {
    const next = { ...input }
    if (!next.apiKey || next.apiKey.startsWith('••••')) next.apiKey = db.llm.apiKey   // 마스킹 값이면 기존 키 유지
    db.llm = next; save()
    return delay({ ok: true }, 400)
  },
}

// ---------------------------------------------------------------- 에이전트 (목 응답)
// 실제로는 backend의 agent가 LLM + MCP tool로 처리. 여기서는 문장 패턴만 보고 흉내낸다
const STATUS_LB = { todo: '대기', doing: '진행', review: '검토', done: '완료', hold: '보류' }
const proposals = new Map()   // 제안 id → 내용 (백엔드 agent_proposals 흉내)
export const agent = {
  send(message, ctx) {
    const text = message.trim()
    const project = db.projects.find((p) => text.includes(p.name)) || db.projects.find((p) => p.id === ctx.projectId)

    if (/task|태스크|작업|할 일/i.test(text) && /등록|추가|만들|생성/.test(text)) {
      const title = (text.match(/['"‘“]([^'"’”]+)['"’”]/) || [])[1]
      if (!title) return delay({ reply: "등록할 Task 이름을 따옴표로 알려주세요.\n예) '로그인 API 개발' Task 등록해줘" }, 600)
      const due = (text.match(/마감[은는]?\s*([^\s.,]+)/) || [])[1] || '미정'
      const proposal = { id: crypto.randomUUID(), tool: 'create_task', title, projectId: project.id, projectName: project.name, status: 'todo', due }
      proposals.set(proposal.id, proposal)
      return delay({ reply: '아래 내용으로 Task를 등록할까요?', proposals: [proposal] }, 700)
    }

    if (/진행|현황|상태|요약/.test(text)) {
      const ts = db.tasks.filter((t) => t.projectId === project.id)
      const cnt = (s) => ts.filter((t) => t.status === s).length
      const p = withProgress(project)
      return delay({
        reply: `${project.name} 진행률은 ${Math.round(p.progress * 100)}%예요.\n대기 ${cnt('todo')} · 진행 ${cnt('doing')} · 검토 ${cnt('review')} · 완료 ${cnt('done')}`,
      }, 600)
    }

    if (/새.*task|new/i.test(text)) {
      const ts = db.tasks.filter((t) => t.isNew)
      return delay({ reply: ts.length ? `새로 올라온 Task ${ts.length}개\n` + ts.map((t) => `· ${t.title} (${STATUS_LB[t.status]})`).join('\n') : '새로 올라온 Task가 없어요.' }, 500)
    }

    return delay({ reply: "지금은 목 응답이에요. 이런 요청을 해 보세요.\n· 프로젝트 A에 '로그인 API 개발' Task 등록해줘\n· 프로젝트 A 진행 현황 알려줘" }, 500)
  },
  reject(id) { proposals.delete(id); return delay({}) },
  approve(id) {
    const proposal = proposals.get(id)
    if (!proposal) return Promise.reject(new Error('제안을 찾을 수 없습니다'))
    proposals.delete(id)
    const p = db.projects.find((x) => x.id === proposal.projectId)
    return tasks.create({
      projectId: proposal.projectId, title: proposal.title, description: `마감 · ${proposal.due}`,
      status: proposal.status, createdBy: 'agent', isNew: true,
      start: Math.max(0, dayIndex(p.startDate)), duration: 3,
    })
  },
}
