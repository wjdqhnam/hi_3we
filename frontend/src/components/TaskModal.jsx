// Task 하나 편집 · 칸반/간트 공용 · 권한: 뷰어 읽기 전용, 멤버 수정, 매니저 이상 삭제
import { useState } from 'react'
import { api } from '../api'
import { useApp } from '../AppContext'
import { atLeast, Field, Modal, STATUS } from './ui'
import { addDays, diffDays } from '../lib/schedule'

// 변경 이력 한 줄 · "김PM · 12/14 10:20 · 진행률 30% → 60%"
const two = (n) => String(n).padStart(2, '0')
const when = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}` }
const md = (s) => (s ? s.slice(5).replace('-', '/') : '-')
function describe(a, names) {
  const d = a.detail || {}
  const who = (id) => (id ? names[id] || id : '없음')
  const part = {
    title: ([x, y]) => `제목 '${x}' → '${y}'`,
    description: () => '설명 수정',
    status: ([x, y]) => `상태 ${STATUS[x]?.label ?? x} → ${STATUS[y]?.label ?? y}`,
    assignee: ([x, y]) => `담당자 ${who(x)} → ${who(y)}`,
    start: ([x, y]) => `시작일 ${md(x)} → ${md(y)}`,
    duration: ([x, y]) => `기간 ${x}일 → ${y}일`,
    progress: ([x, y]) => `진행률 ${Math.round(x * 100)}% → ${Math.round(y * 100)}%`,
    blocker: ([x, y]) => (!y ? '막힘 메모 해제' : `막힘 메모 ${x ? '변경' : '설정'}: ${y}`),
    dependsOn: () => '선행 Task 변경',
  }
  const fields = (keys) => keys.filter((k) => part[k] && Array.isArray(d[k])).map((k) => part[k](d[k])).join(', ')
  if (a.action === 'task.create') return '생성'
  if (a.action === 'task.delete') return '삭제'
  if (a.action === 'reschedule.apply') return `일정 조정${d.cause === 'pushed' ? '(선행 때문에 밀림)' : ''} · ${fields(['start', 'duration'])}${d.reason ? ` · 이유: ${d.reason}` : ''}`
  return fields(Object.keys(d)) || a.action
}

function Activity({ taskId, users }) {
  const [rows, setRows] = useState(null)
  const names = Object.fromEntries(users.map((u) => [u.id, u.name]))
  const load = (e) => { if (e.currentTarget.open && !rows) api.tasks.activity(taskId).then(setRows, (err) => setRows({ error: err.message })) }
  return (
    <details className="ac-box" onToggle={load}>
      <summary className="ac-sum">변경 이력</summary>
      {!rows ? <p className="ac-empty">불러오는 중…</p>
        : rows.error ? <p className="ac-empty">{rows.error}</p>
        : !rows.length ? <p className="ac-empty">아직 기록이 없어요</p>
        : <ul className="ac-list">{rows.map((a) => <li key={a.id}><b>{a.userName || a.userId || '알 수 없음'}</b> · {when(a.at)} · {describe(a, names)}</li>)}</ul>}
    </details>
  )
}


export default function TaskModal({ task, tasks = [], users = [], onClose }) {
  const { user, current, bump, notify } = useApp()
  const ro = !atLeast(user, 'member')
  const [f, setF] = useState({
    title: task.title || '', description: task.description || '', status: task.status,
    assignee: task.assignee || '', progress: Math.round((task.progress || 0) * 100),
    date: addDays(current.startDate, task.start || 0), duration: task.duration || 1,
    dependsOn: task.dependsOn || [], blocker: task.blocker || '',
  })
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const toggleDep = (id) => setF((x) => ({ ...x, dependsOn: x.dependsOn.includes(id) ? x.dependsOn.filter((d) => d !== id) : [...x.dependsOn, id] }))

  const run = async (fn, msg) => {
    setBusy(true)
    try { await fn(); bump(); notify(msg); onClose() } catch (e) { notify(e.message) } finally { setBusy(false) }
  }
  const save = () => run(() => api.tasks.update(task.id, {
    title: f.title.trim(), description: f.description, status: f.status,
    assignee: f.assignee || null, progress: Math.min(100, Math.max(0, +f.progress || 0)) / 100,
    start: Math.max(0, diffDays(current.startDate, f.date) || 0), duration: Math.max(1, Math.round(+f.duration) || 1),
    dependsOn: f.dependsOn, blocker: f.blocker.trim() || null,
  }), '저장했어요')
  const remove = () => run(() => api.tasks.remove(task.id), '삭제했어요')

  const others = tasks.filter((t) => t.id !== task.id)
  return (
    <Modal title={ro ? 'Task 보기' : 'Task 편집'} onClose={onClose} actions={<>
      {atLeast(user, 'manager') && (confirmDel
        ? <button className="btn sm" style={{ background: 'var(--red)', marginRight: 'auto' }} onClick={remove} disabled={busy}>정말 삭제</button>
        : <button className="btn ghost sm" style={{ color: 'var(--red)', marginRight: 'auto' }} onClick={() => setConfirmDel(true)} disabled={busy}>삭제</button>)}
      <button className="btn ghost sm" onClick={onClose}>{ro ? '닫기' : '취소'}</button>
      {!ro && <button className="btn sm" onClick={save} disabled={busy || !f.title.trim()}>저장</button>}
    </>}>
      <fieldset disabled={ro || busy} style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '60vh', overflowY: 'auto' }}>
        <Field label="제목" htmlFor="tm-title"><input id="tm-title" className="input" value={f.title} onChange={set('title')} maxLength={200} /></Field>
        <Field label="설명" htmlFor="tm-desc"><textarea id="tm-desc" className="input" rows={3} value={f.description} onChange={set('description')} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>{/* flex 면 select 가 글자 폭만큼만 차지 */}
          <Field label="상태" htmlFor="tm-status">
            <select id="tm-status" className="input" value={f.status} onChange={set('status')}>
              {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="담당자" htmlFor="tm-assignee">
            <select id="tm-assignee" className="input" value={f.assignee} onChange={set('assignee')}>
              <option value="">없음</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Field label="시작일" htmlFor="tm-date"><input id="tm-date" type="date" className="input" min={current.startDate} value={f.date} onChange={set('date')} /></Field>
          <Field label="기간(일)" htmlFor="tm-dur"><input id="tm-dur" type="number" className="input" min={1} max={3650} value={f.duration} onChange={set('duration')} /></Field>
          <Field label="진행률(%)" htmlFor="tm-prog"><input id="tm-prog" type="number" className="input" min={0} max={100} value={f.progress} onChange={set('progress')} /></Field>
        </div>
        {others.length > 0 && (
          <Field label="선행 Task">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {others.map((t) => (
                <label key={t.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
                  <input type="checkbox" checked={f.dependsOn.includes(t.id)} onChange={() => toggleDep(t.id)} />{t.title}
                </label>
              ))}
            </div>
          </Field>
        )}
        <Field label="막힘 메모" htmlFor="tm-blocker"><input id="tm-blocker" className="input" value={f.blocker} onChange={set('blocker')} maxLength={500} placeholder="없으면 비워 두세요" /></Field>
      </fieldset>
      <Activity taskId={task.id} users={users} />
    </Modal>
  )
}
