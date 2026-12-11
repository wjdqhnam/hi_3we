// 3. 프로젝트 관리 · 프로젝트 카드 · 새 프로젝트
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '../api'
import { useApp } from '../AppContext'
import { atLeast, AvatarGroup, Badge, Field, Modal, PROJECT_STATUS_COLOR, ProgressBar, soft } from '../components/ui'

const COLORS = ['#2F6FEB', '#F59F00', '#12B886', '#7C5CFF', '#F03E3E']
const STATUSES = ['대기', '진행', '검토', '완료']

function ColorPicker({ value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 10 }}>
      {COLORS.map((c) => (
        <button key={c} type="button" aria-label={c} aria-pressed={value === c} onClick={() => onChange(c)}
          style={{ width: 28, height: 28, borderRadius: 8, background: c, border: 0, outline: value === c ? `3px solid ${soft(c, 40)}` : 'none', outlineOffset: 2 }} />
      ))}
    </div>
  )
}

function EditProject({ project, users, onClose, onSaved, onRemoved }) {
  const { user, notify } = useApp()
  const [form, setForm] = useState({
    name: project.name, description: project.description || '', color: project.color, status: project.status,
    startDate: project.startDate, targetDate: project.targetDate || '', members: project.members,
  })
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const toggle = (id) => setForm({ ...form, members: form.members.includes(id) ? form.members.filter((m) => m !== id) : [...form.members, id] })
  const save = async (e) => {
    e?.preventDefault()
    if (!form.name.trim() || busy) return
    setBusy(true)
    try {
      const p = await api.projects.update(project.id, { ...form, name: form.name.trim(), targetDate: form.targetDate || null })
      onSaved(p)
    } catch (err) {
      // 실패 시 서버 문구 그대로 보여 주고 모달 유지
      notify(err.message)
      setBusy(false)
    }
  }
  const remove = async () => {
    setBusy(true)
    try {
      await api.projects.remove(project.id)
      onRemoved(project)
    } catch (err) {
      notify(err.message)
      setBusy(false)
    }
  }
  if (confirming) return (
    <Modal title="프로젝트 삭제" onClose={() => setConfirming(false)} actions={<>
      <button className="btn ghost sm" onClick={() => setConfirming(false)} disabled={busy}>취소</button>
      <button className="btn sm" style={{ background: 'var(--red)' }} onClick={remove} disabled={busy}>삭제</button>
    </>}>
      <p><b>{project.name}</b> 프로젝트와 Task 가 모두 지워집니다. 되돌릴 수 없어요.</p>
    </Modal>
  )
  return (
    <Modal title="프로젝트 수정" onClose={onClose} actions={<>
      {atLeast(user, 'admin') && <button className="btn ghost sm" style={{ color: 'var(--red)', marginRight: 'auto' }} onClick={() => setConfirming(true)} disabled={busy}>삭제</button>}
      <button className="btn ghost sm" onClick={onClose}>취소</button>
      <button className="btn sm" onClick={save} disabled={!form.name.trim() || busy}>저장</button>
    </>}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="이름" htmlFor="ep-name"><input id="ep-name" className="input" value={form.name} onChange={set('name')} autoFocus /></Field>
        <Field label="설명" htmlFor="ep-desc"><textarea id="ep-desc" className="input" rows={3} maxLength={5000} value={form.description} onChange={set('description')} /></Field>
        <Field label="상태" htmlFor="ep-status">
          <select id="ep-status" className="input" value={form.status} onChange={set('status')}>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="시작일" htmlFor="ep-start"><input id="ep-start" className="input" type="date" required value={form.startDate} onChange={set('startDate')} /></Field>
        <Field label="목표일 (비우면 없음)" htmlFor="ep-target"><input id="ep-target" className="input" type="date" value={form.targetDate} onChange={set('targetDate')} /></Field>
        <Field label="색"><ColorPicker value={form.color} onChange={(c) => setForm({ ...form, color: c })} /></Field>
        <Field label="멤버">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', maxHeight: 160, overflow: 'auto' }}>
            {users.map((u) => (
              <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={form.members.includes(u.id)} onChange={() => toggle(u.id)} />{u.name}
              </label>
            ))}
          </div>
        </Field>
      </form>
    </Modal>
  )
}

function NewProject({ onClose, onCreated }) {
  const { notify } = useApp()
  const [form, setForm] = useState({ name: '', description: '', color: COLORS[0], startDate: new Date().toISOString().slice(0, 10) })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const submit = async (e) => {
    e?.preventDefault()
    if (!form.name.trim()) return
    setBusy(true)
    try {
      onCreated(await api.projects.create(form))
    } catch (err) {
      notify(err.message)
      setBusy(false)
    }
  }
  return (
    <Modal title="새 프로젝트" onClose={onClose} actions={<>
      <button className="btn ghost sm" onClick={onClose}>취소</button>
      <button className="btn sm" onClick={submit} disabled={!form.name.trim() || busy}>만들기</button>
    </>}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="이름" htmlFor="np-name"><input id="np-name" className="input" value={form.name} onChange={set('name')} autoFocus /></Field>
        <Field label="설명" htmlFor="np-desc"><textarea id="np-desc" className="input" rows={3} value={form.description} onChange={set('description')} /></Field>
        <Field label="시작일" htmlFor="np-start"><input id="np-start" className="input" type="date" value={form.startDate} onChange={set('startDate')} /></Field>
        <Field label="색">
          <ColorPicker value={form.color} onChange={(c) => setForm({ ...form, color: c })} />
        </Field>
      </form>
    </Modal>
  )
}

export default function Projects() {
  const { user, projects, current, selectProject, reloadProjects, version, bump, notify } = useApp()
  const canManage = atLeast(user, 'manager')
  const [users, setUsers] = useState([])
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null)

  useEffect(() => { api.users.list().then(setUsers).catch((e) => notify(e.message)) }, [version])
  // ?new=1 은 manager 이상만 열고, 권한이 없어도 파라미터는 지운다
  useEffect(() => { if (params.get('new') === '1') { if (canManage) setCreating(true); setParams({}, { replace: true }) } }, [params, setParams, canManage])

  const names = (ids) => ids.map((id) => users.find((u) => u.id === id)?.name).filter(Boolean)

  return (
    <>
      <div className="page-title">
        <h1>프로젝트 관리</h1><span className="spacer" />
        {canManage && <button className="btn sm" onClick={() => setCreating(true)}>+ 새 프로젝트</button>}
      </div>

      {canManage && current && (
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', marginBottom: 16 }}>
          <span>선택된 프로젝트: <b>{current.name}</b></span><span className="spacer" style={{ flex: 1 }} />
          <button className="btn ghost sm" onClick={() => setEditing(current)}>수정</button>
        </div>
      )}

      <div className="project-grid">
        {projects.map((p) => (
          <button key={p.id} className={`card project-card${p.id === current?.id ? ' current' : ''}`} onClick={() => selectProject(p.id)}
            title="클릭하면 현재 프로젝트로 선택">
            <div className="top">
              <div className="ico" style={{ background: soft(p.color) }}><i style={{ background: p.color }} /></div>
              <span className="name">{p.name}</span>
              <Badge color={PROJECT_STATUS_COLOR[p.status] || 'var(--muted)'}>{p.status}</Badge>
            </div>
            <div className="desc">{p.description || '설명 없음'}</div>
            <div className="pct-line"><span>진행률</span><b style={{ color: p.color }}>{Math.round(p.progress * 100)}%</b></div>
            <ProgressBar value={p.progress} color={p.color} />
            <div className="bottom"><AvatarGroup names={names(p.members)} /><span>Task {p.taskCount}개</span></div>
          </button>
        ))}
        {canManage && <button className="project-add" onClick={() => setCreating(true)}>+ 새 프로젝트</button>}
      </div>

      {creating && <NewProject onClose={() => setCreating(false)} onCreated={async (p) => {
        setCreating(false)
        await reloadProjects()
        selectProject(p.id)
        bump()
        notify(`${p.name}을(를) 만들었어요`)
      }} />}

      {editing && <EditProject project={editing} users={users} onClose={() => setEditing(null)}
        onSaved={async (p) => {
          setEditing(null)
          await reloadProjects()
          bump()
          notify(`${p.name}을(를) 수정했어요`)
        }}
        onRemoved={async (p) => {
          setEditing(null)
          await reloadProjects()
          bump()
          notify(`${p.name}을(를) 삭제했어요`)
        }} />}
    </>
  )
}
