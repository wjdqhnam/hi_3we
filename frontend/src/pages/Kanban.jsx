// 5. 칸반보드 · 대기 / 진행 / 검토 / 완료 · 끌어서 상태 변경
// Agent가 등록한 Task는 'NEW · Agent' 표시 (다른 열로 옮기면 표시 해제)
import { useEffect, useState } from 'react'
import { api, dayIndex } from '../api'
import { useApp } from '../AppContext'
import { atLeast, soft, STATUS } from '../components/ui'
import TaskModal from '../components/TaskModal'

const COLS = ['todo', 'doing', 'review', 'done']   // 보류(hold)는 열 대신 아래 접이식 영역

export default function Kanban() {
  const { user, current, version, bump, notify } = useApp()
  const [tasks, setTasks] = useState([])
  const [users, setUsers] = useState([])
  const [over, setOver] = useState(null)
  const [adding, setAdding] = useState(null)
  const [title, setTitle] = useState('')
  const [open, setOpen] = useState(null)
  const canEdit = atLeast(user, 'member')

  useEffect(() => { api.users.list().then(setUsers).catch(() => {}) }, [version])
  useEffect(() => { if (current) api.tasks.list(current.id).then(setTasks) }, [current, version])
  if (!current) return null

  const move = async (id, status) => {
    const t = tasks.find((x) => x.id === id)
    if (!t || t.status === status) return
    const patch = { status, isNew: false }
    setTasks((ts) => ts.map((x) => (x.id === id ? { ...x, ...patch } : x)))   // 화면 먼저 반영
    try { await api.tasks.update(id, patch) } catch (e) { notify(e.message) }
    bump()   // 실패해도 서버 값으로 되돌림
  }

  const add = async (status) => {
    if (!title.trim()) { setAdding(null); return }
    try {
      await api.tasks.create({ projectId: current.id, title: title.trim(), status, start: Math.max(0, dayIndex(current.startDate)) })
      setTitle(''); setAdding(null); bump()
    } catch (e) { notify(e.message) }
  }

  const initial = (id) => users.find((u) => u.id === id)?.name?.[0]
  const held = tasks.filter((t) => t.status === 'hold')

  return (
    <>
      <div className="page-title"><h1>업무 보드</h1></div>
      <div className="kanban">
        {COLS.map((s) => {
          const list = tasks.filter((t) => t.status === s).sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0))
          const st = STATUS[s]
          return (
            <section key={s} className={`kcol${over === s ? ' over' : ''}`}
              onDragOver={canEdit ? (e) => { e.preventDefault(); setOver(s) } : undefined}
              onDragLeave={() => setOver(null)}
              onDrop={canEdit ? (e) => { e.preventDefault(); setOver(null); move(e.dataTransfer.getData('text/plain'), s) } : undefined}>
              <div className="kcol-head"><i style={{ background: st.color }} />{st.label}<span className="count">{list.length}</span></div>

              {list.map((t) => (
                <article key={t.id} className={`kcard${t.isNew ? ' new' : ''}`} draggable={canEdit}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
                  onClick={() => setOpen(t)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(t)} style={{ cursor: 'pointer' }}>
                  {t.isNew && <span className="new-tag">NEW · Agent</span>}
                  <div className="title">{t.title}</div>
                  {t.description && <div className="sub">{t.description}</div>}
                  <div className="foot">
                    <span className="tag" style={{ background: soft(st.color, 20), color: st.color }}>{st.label}</span>
                    <span className="avatar-sm" style={{ background: '#C9D8F5', width: 24, height: 24, border: 0 }} title={users.find((u) => u.id === t.assignee)?.name}>
                      {initial(t.assignee)}
                    </span>
                  </div>
                </article>
              ))}

              {!canEdit ? null : adding === s ? (
                <form onSubmit={(e) => { e.preventDefault(); add(s) }}>
                  <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => add(s)}
                    placeholder="Task 이름 · Enter" style={{ background: '#fff' }} />
                </form>
              ) : (
                <button className="kadd" onClick={() => { setAdding(s); setTitle('') }}>+ Task 추가</button>
              )}
            </section>
          )
        })}
      </div>
      {held.length > 0 && (
        <details className="khold">
          <summary>{STATUS.hold.label} {held.length}개 · 예상 종료 · 진행률에서 빠짐 (카드를 위 열로 끌면 다시 진행)</summary>
          <div className="khold-list">
            {held.map((t) => (
              <button key={t.id} className="kcard" draggable={canEdit} onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => setOpen(t)}>
                <span className="title">{t.title}</span>
              </button>
            ))}
          </div>
        </details>
      )}
      {open && <TaskModal task={open} tasks={tasks} users={users} onClose={() => setOpen(null)} />}
    </>
  )
}
