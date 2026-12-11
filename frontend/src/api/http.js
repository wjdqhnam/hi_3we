// 실제 백엔드(Node.js API) 호출 · mock.js 와 같은 함수 모양
// 엔드포인트는 docs(설계/API.md) 기준 제안 · 백엔드 구현에 맞춰 수정
const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api'

async function request(method, path, body) {
  const token = sessionStorage.getItem('pm-token')
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  // status · code 를 붙여 던짐 · 화면이 409(동시 수정) 같은 경우를 문구 대신 코드로 판별
  // 임시 비밀번호 상태 → AppLayout 이 비밀번호 변경 창을 띄움
  if (data.code === 'PASSWORD_CHANGE_REQUIRED') window.dispatchEvent(new Event('pm:password-required'))
  if (!res.ok) throw Object.assign(new Error(data.message || `요청 실패 (${res.status})`), { status: res.status, code: data.code })
  return data
}
const get = (p) => request('GET', p)
const post = (p, b) => request('POST', p, b)
const patch = (p, b) => request('PATCH', p, b)
const put = (p, b) => request('PUT', p, b)
const del = (p) => request('DELETE', p)
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString()

export const auth = {
  login: (loginId, password) => post('/auth/login', { loginId, password }),   // → { token, user }
  me: () => get('/auth/me'),
  logout: () => post('/auth/logout'),                                          // 서버에서 토큰 폐기
  changePassword: (current, next) => post('/auth/password', { current, next }), // 성공하면 기존 토큰 모두 폐기 → 다시 로그인
}
export const projects = {
  list: () => get('/projects'),
  create: (input) => post('/projects', input),
  update: (id, input) => patch(`/projects/${id}`, input),
  remove: (id) => del(`/projects/${id}`),
  baseline: (id) => post(`/projects/${id}/baseline`),                          // 지금 계획을 기준선으로
  reschedule: (id, body) => post(`/projects/${id}/reschedule`, body),          // { changes, apply?, expect? }
  activity: (id) => get(`/projects/${id}/activity`),                          // 프로젝트 변경 이력
}
export const tasks = {
  list: (projectId) => get(projectId ? `/projects/${projectId}/tasks` : '/tasks'),
  recent: (limit = 5) => get(`/tasks?sort=recent&limit=${limit}`),
  create: (input) => post('/tasks', input),
  update: (id, input) => patch(`/tasks/${id}`, input),
  remove: (id) => del(`/tasks/${id}`),
  digest: (projectId) => get(`/tasks/digest?${qs({ projectId })}`),           // 어제 대비 변화
  workload: (projectId) => get(`/tasks/workload?${qs({ projectId })}`),       // 담당자별 업무량
  activity: (id) => get(`/tasks/${id}/activity`),                             // Task 변경 이력
}
export const docs = {
  tree: (projectId) => get(`/projects/${projectId}/docs`),
  save: (projectId, folder, name, content) => put(`/projects/${projectId}/docs`, { folder, name, content }),
  search: (q, projectId) => get(`/docs/search?${qs({ q, projectId })}`),
}
export const users = {
  list: () => get('/users'),
  update: (id, input) => patch(`/users/${id}`, input),
  invite: (input) => post('/users/invite', input),
}
export const mcp = { info: () => get('/mcp') }
export const llm = {
  get: () => get('/settings/llm'),
  save: (input) => put('/settings/llm', input),
}
export const agent = {
  send: (message, ctx) => post('/agent/chat', { message, ...ctx }),   // → { reply, proposals[] }
  approve: (id) => post('/agent/approve', { id }),                     // 제안 id 만 · 서버가 저장된 내용으로 실행 → task
  reject: (id) => post('/agent/reject', { id }),
}
export const dayIndex = (startDate, date = new Date()) => {
  const s = new Date(startDate + 'T00:00:00')
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((d - s) / 86400000)
}
