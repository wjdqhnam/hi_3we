// 내 할 일 · 모든 프로젝트에서 나에게 배정된 미완료 Task · 진행률 · 상태 · 막힘 메모를 바로 수정
import { useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import { api } from '../api'
import { useApp } from '../AppContext'
import { DelayBadge, STATUS } from '../components/ui'
import TaskModal from '../components/TaskModal'
import { addDays, scheduleOf, STALE_DAYS, staleDaysOf, todayStr } from '../lib/schedule'

// 한 Task 는 한 묶음에만 · 막힘 메모가 있으면 해결이 먼저라 막힘 묶음으로
const GROUPS = [
  { key: 'late', label: '지연 · 마감 초과' },
  { key: 'week', label: '오늘 · 이번 주 마감' },
  { key: 'doing', label: '진행 중' },
  { key: 'soon', label: '곧 시작' },
  { key: 'blocked', label: '막힘 메모 있음' },
]
const groupOf = (t, s, weekEnd) =>
  t.blocker ? 'blocked'
    : s.state === 'overdue' || s.state === 'behind' ? 'late'
      : s.dueDate <= weekEnd ? 'week'
        : s.state === 'notStarted' || s.state === 'waiting' ? 'soon' : 'doing'
const md = (d) => d.slice(5).replace('-', '/')

function Row({ t, onPatch, onOpen }) {
  const [pct, setPct] = useState(Math.round((t.progress || 0) * 100))
  const [memo, setMemo] = useState(null)
  useEffect(() => setPct(Math.round((t.progress || 0) * 100)), [t.progress])
  const commit = () => pct !== Math.round((t.progress || 0) * 100) && onPatch(t, { progress: pct / 100 })
  const stop = (e) => e.stopPropagation()
  const s = t.s
  return (
    <li className={`my-row${t.stale > STALE_DAYS ? ' my-stale' : ''}`} onClick={() => onOpen(t)} onKeyDown={(e) => e.target === e.currentTarget && e.key === 'Enter' && onOpen(t)} tabIndex={0}>
      <div className="my-main">
        <span className="my-proj"><span className="swatch" style={{ background: t.project.color }} />{t.project.name}</span>
        <b className="my-title">{t.title}</b>
        <span className="my-due">{md(s.startDate)} ~ {md(s.dueDate)}</span>
        <DelayBadge s={s} />
        {t.stale > STALE_DAYS && <span className="my-nudge">진행률을 올려 주세요 · {t.stale}일째 그대로</span>}
        {t.blocker && <span className="my-blocker">막힘: {t.blocker}</span>}
      </div>
      <div className="my-ctrl" onClick={stop} onKeyDown={stop}>
        <input type="range" min={0} max={100} step={10} value={pct} aria-label={`${t.title} 진행률`}
          onChange={(e) => setPct(+e.target.value)} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
        <span className="my-pct">{pct}%</span>
        <select className="select my-status" value={t.status} aria-label={`${t.title} 상태`} onChange={(e) => onPatch(t, { status: e.target.value })}>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        {memo !== null ? (
          <form className="my-memo" onSubmit={(e) => { e.preventDefault(); onPatch(t, { blocker: memo.trim() || null }); setMemo(null) }}>
            <input className="input" autoFocus maxLength={500} value={memo} placeholder="무엇이 막혔나요?" onChange={(e) => setMemo(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setMemo(null)} />
            <button className="btn sm">저장</button>
          </form>
        ) : t.blocker
          ? <button className="btn ghost sm" onClick={() => onPatch(t, { blocker: null })}>막힘 해제</button>
          : <button className="btn ghost sm" onClick={() => setMemo('')}>막힘 메모</button>}
      </div>
    </li>
  )
}

export default function MyTasks() {
  const { user, projects, selectProject, version, bump, notify } = useApp()
  const [tasks, setTasks] = useState(null)
  const [users, setUsers] = useState([])
  const [open, setOpen] = useState(null)

  useEffect(() => { api.tasks.list().then(setTasks, (e) => notify(e.message)) }, [version, notify])
  useEffect(() => { api.users.list().then(setUsers).catch(() => {}) }, [])

  if (user.role === 'viewer') return <Navigate to="/dashboard" replace />

  // 화면에서 먼저 바꾸고 실패하면 되돌림
  const patch = async (t, input) => {
    const before = tasks
    setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, ...input } : x)))
    try { await api.tasks.update(t.id, input); bump() } catch (e) { setTasks(before); notify(e.message) }
  }
  // TaskModal 은 현재 프로젝트의 시작일을 쓰므로 그 Task 의 프로젝트로 바꾼 뒤 엶
  const openTask = (t) => { selectProject(t.projectId); setOpen(t) }

  const today = todayStr()
  const weekEnd = addDays(today, (7 - new Date().getDay()) % 7)
  const byId = Object.fromEntries(projects.map((p) => [p.id, p]))
  const taskById = new Map((tasks || []).map((t) => [t.id, t]))
  const mine = (tasks || [])
    .filter((t) => t.assignee === user.id && t.status !== 'done' && t.status !== 'hold' && byId[t.projectId])
    .map((t) => {
      const s = scheduleOf(t, byId[t.projectId].startDate, today, taskById)
      return { ...t, s, project: byId[t.projectId], stale: staleDaysOf(t, today), group: groupOf(t, s, weekEnd) }
    })
    .sort((a, b) => (a.s.dueDate < b.s.dueDate ? -1 : a.s.dueDate > b.s.dueDate ? 1 : 0))

  return (
    <>
      <div className="page-title"><h1>내 할 일</h1><span className="my-count">미완료 {mine.length}개</span></div>
      {!tasks ? <p className="my-empty">불러오는 중…</p>
        : !mine.length ? <div className="card card-pad my-empty">나에게 배정된 미완료 Task 가 없어요.</div>
          : GROUPS.map((g) => {
            const rows = mine.filter((t) => t.group === g.key)
            return rows.length > 0 && (
              <section key={g.key} className={`card card-pad my-group my-${g.key}`}>
                <h2 className="card-title">{g.label}<span className="my-count">{rows.length}</span></h2>
                <ul className="my-list">{rows.map((t) => <Row key={t.id} t={t} onPatch={patch} onOpen={openTask} />)}</ul>
              </section>
            )
          })}
      {open && <TaskModal task={open} tasks={(tasks || []).filter((t) => t.projectId === open.projectId)} users={users} onClose={() => setOpen(null)} />}
    </>
  )
}
