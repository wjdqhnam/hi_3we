// 앱 전체 상태 · 로그인 사용자 · 프로젝트 목록 · 현재 프로젝트 · 에이전트 대화 · 알림
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from './api'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

const TOKEN = 'pm-token'
const CUR = 'pm-current-project'
const CHAT = 'pm-agent-chat'
const ss = {
  get: (k) => { try { return sessionStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v) } catch { /* 무시 */ } },
}

const WELCOME = { id: 'w', who: 'agent', text: "안녕하세요. 프로젝트 Task 등록 · 진행 현황 조회를 도와드려요.\n예) 프로젝트 A에 '로그인 API 개발' Task 등록해줘" }

export function AppProvider({ children }) {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(true)
  const [projects, setProjects] = useState([])
  const [currentId, setCurrentId] = useState(ss.get(CUR))
  const [version, setVersion] = useState(0)          // Task 변경 시 화면 다시 불러오기
  const [messages, setMessages] = useState(() => {
    try { return JSON.parse(ss.get(CHAT)) || [WELCOME] } catch { return [WELCOME] }
  })
  const [toast, setToast] = useState(null)

  const notify = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 2200)
  }, [])

  // 새로고침 시 토큰으로 로그인 상태 복구
  useEffect(() => {
    const token = ss.get(TOKEN)
    if (!token) { setBooting(false); return }
    api.auth.me(token).then(setUser).catch(() => ss.set(TOKEN, null)).finally(() => setBooting(false))
  }, [])

  const reloadProjects = useCallback(() => api.projects.list().then((ps) => {
    setProjects(ps)
    setCurrentId((id) => (ps.some((p) => p.id === id) ? id : ps[0]?.id))
    return ps
  }), [])

  useEffect(() => { if (user) reloadProjects() }, [user, version, reloadProjects])
  useEffect(() => { ss.set(CUR, currentId) }, [currentId])
  useEffect(() => { ss.set(CHAT, JSON.stringify(messages)) }, [messages])   // 새로고침해도 대화 유지

  const login = async (loginId, password) => {
    const { token, user } = await api.auth.login(loginId, password)
    ss.set(TOKEN, token)
    setUser(user)
  }
  // 서버 토큰도 폐기 · 실패해도(이미 만료 등) 화면은 로그아웃
  const logout = () => { api.auth.logout().catch(() => {}); ss.set(TOKEN, null); setUser(null); setMessages([WELCOME]) }

  const value = useMemo(() => ({
    user, booting, login, logout,
    projects, reloadProjects,
    current: projects.find((p) => p.id === currentId) || projects[0],
    selectProject: setCurrentId,
    version, bump: () => setVersion((v) => v + 1),
    messages, setMessages,
    notify,
  }), [user, booting, projects, currentId, version, messages, notify, reloadProjects])

  return (
    <Ctx.Provider value={value}>
      {children}
      {toast && <div className="toast" role="status">{toast}</div>}
    </Ctx.Provider>
  )
}
