// 공통 틀 · 상단 헤더 + 좌측 메뉴 + 우측 에이전트(패널 · 접힌 사이드)
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useApp } from '../AppContext'
import { USE_MOCK } from '../api'
import AgentChat from '../components/AgentChat'
import Icon from '../components/icons'
import PasswordModal from '../components/PasswordModal'
import { AgentIcon, atLeast, Chevron, Logo, ROLES } from '../components/ui'

// agent: panel = 우측 패널 펼침 · rail = 접힌 사이드 · none = 없음(에이전트 페이지)
export const MENU = [
  { to: '/dashboard', label: '대시보드', icon: 'dashboard', agent: 'panel' },
  { to: '/my', label: '내 할 일', icon: 'my', agent: 'panel' },
  { to: '/projects', label: '프로젝트 관리', icon: 'projects', agent: 'panel' },
  { to: '/gantt', label: 'WBS 일정표', icon: 'gantt', agent: 'panel' },
  { to: '/kanban', label: '업무 보드', icon: 'kanban', agent: 'panel' },
  { to: '/docs', label: '문서', icon: 'docs', agent: 'panel' },
  { to: '/agent', label: '에이전트', icon: 'agent', agent: 'none' },
]
export const ADMIN_MENU = [
  { to: '/admin/permissions', label: '권한 관리', icon: 'perm', agent: 'rail' },
  { to: '/admin/mcp', label: 'MCP 연결', icon: 'mcp', agent: 'rail' },
  { to: '/admin/llm', label: 'LLM 설정', icon: 'llm', agent: 'rail' },
]

function useOutside(ref, onOut) {
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && onOut()
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [ref, onOut])
}

function ProjectSelect() {
  const { user, projects, current, selectProject } = useApp()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const nav = useNavigate()
  useOutside(ref, () => setOpen(false))
  if (!current) return <div className="project-select"><button disabled><span className="name">불러오는 중…</span></button></div>
  return (
    <div className="project-select" ref={ref}>
      <button aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)} title={current.name}>
        <span className="swatch" style={{ background: current.color }} />
        <span className="name">{current.name}</span>
        <span className="chev" style={{ color: 'var(--muted)', display: 'inline-flex' }}><Chevron /></span>
      </button>
      {open && (
        <div className="menu" role="listbox">
          {projects.map((p) => (
            <button key={p.id} role="option" aria-selected={p.id === current.id} className={`menu-item${p.id === current.id ? ' on' : ''}`}
              onClick={() => { selectProject(p.id); setOpen(false) }}>
              <span className="swatch" style={{ background: p.color }} />{p.name}
              {p.id === current.id && <svg className="check" width="14" height="10" viewBox="0 0 14 10"><path d="M1.5 5l3.5 3.5 7.5-7.5" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" /></svg>}
            </button>
          ))}
          {atLeast(user, 'manager') && <>
            <div className="menu-sep" />
            <button className="menu-item add" onClick={() => { setOpen(false); nav('/projects?new=1') }}>+ 새 프로젝트</button>
          </>}
        </div>
      )}
    </div>
  )
}

function UserMenu({ onPassword }) {
  const { user, logout } = useApp()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useOutside(ref, () => setOpen(false))
  return (
    <div className="user-menu" ref={ref}>
      <button className="avatar" aria-label="내 계정" onClick={() => setOpen((o) => !o)} style={{ fontWeight: 700, color: 'var(--text-sub)' }}>{user.name[0]}</button>
      {open && (
        <div className="menu">
          <div style={{ padding: '6px 10px 10px' }}>
            <b style={{ display: 'block' }}>{user.name}</b>
            <small style={{ color: 'var(--muted)' }}>{ROLES[user.role]?.label} · {user.loginId}</small>
          </div>
          <div className="menu-sep" />
          <button className="menu-item" onClick={() => { setOpen(false); onPassword() }}>비밀번호 변경</button>
          <button className="menu-item" onClick={logout}>로그아웃</button>
        </div>
      )}
    </div>
  )
}

// 상단 검색 · Enter 로 전체 프로젝트 문서 검색 (GET /docs/search) 화면으로
function SearchBox() {
  const [q, setQ] = useState('')
  const nav = useNavigate()
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`/docs?q=${encodeURIComponent(q.trim())}`) }} style={{ display: 'contents' }}>
      <input className="search" placeholder="문서 검색 (Enter)" aria-label="문서 검색" value={q} onChange={(e) => setQ(e.target.value)} />
    </form>
  )
}

export default function AppLayout() {
  const { user } = useApp()
  const { pathname } = useLocation()
  const item = [...MENU, ...ADMIN_MENU].find((m) => pathname.startsWith(m.to)) || MENU[0]
  // 860px 이하는 패널이 본문 위에 떠서 덮음 (styles.css) → 기본은 접힘
  const panelByDefault = () => item.agent === 'panel' && window.matchMedia('(min-width: 861px)').matches
  const [agentOpen, setAgentOpen] = useState(panelByDefault)
  const [pwOpen, setPwOpen] = useState(false)
  const [pwForced, setPwForced] = useState(false)

  // 화면을 옮기면 그 화면의 기본 상태로 (일반 = 펼침 · 관리 = 접힘)
  useEffect(() => { setAgentOpen(panelByDefault()) }, [item.agent])
  // 서버가 PASSWORD_CHANGE_REQUIRED 로 막으면 (api/http.js) 닫을 수 없는 변경 창
  useEffect(() => {
    const h = () => setPwForced(true)
    window.addEventListener('pm:password-required', h)
    return () => window.removeEventListener('pm:password-required', h)
  }, [])

  const navItem = (m) => (
    <NavLink key={m.to} to={m.to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} title={m.label}>
      <Icon name={m.icon} /><span className="lb">{m.label}</span>
    </NavLink>
  )

  return (
    <div className="app">
      <header className="header">
        <div className="brand"><Logo /><span>프로젝트 관리</span></div>
        <SearchBox />
        {USE_MOCK && <span className="badge" style={{ background: 'var(--field)', color: 'var(--muted)', fontSize: 12 }}>목 데이터</span>}
        <UserMenu onPassword={() => setPwOpen(true)} />
      </header>
      <div className="app-body">
        <nav className="sidebar" aria-label="메뉴">
          <div className="side-label">프로젝트</div>
          <ProjectSelect />
          <div className="side-sep" />
          {MENU.filter((m) => m.to !== '/my' || user.role !== 'viewer').map(navItem)}
          {user.role === 'admin' && <>
            <div className="side-sep" />
            <div className="side-label">관리</div>
            {ADMIN_MENU.map(navItem)}
          </>}
        </nav>

        <main className="main"><Outlet /></main>

        {item.agent !== 'none' && (agentOpen ? (
          <aside className="agent-panel" aria-label="에이전트">
            <div className="agent-panel-head">
              <AgentIcon /> 에이전트
              <span className="spacer" />
              <button className="icon-btn" onClick={() => setAgentOpen(false)} aria-label="에이전트 접기" title="접기"><Chevron dir="right" /></button>
            </div>
            <AgentChat />
          </aside>
        ) : (
          <button className="agent-rail" onClick={() => setAgentOpen(true)} aria-label="에이전트 펼치기" title="에이전트 펼치기">
            <AgentIcon size={32} />
            <Chevron dir="left" />
            <span className="vertical">에이전트</span>
          </button>
        ))}
      </div>
      {(pwOpen || pwForced || user.mustChangePassword) && <PasswordModal forced={pwForced || !!user.mustChangePassword} onClose={() => { setPwOpen(false); setPwForced(false) }} />}
    </div>
  )
}
