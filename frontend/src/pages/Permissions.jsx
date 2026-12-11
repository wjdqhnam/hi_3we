// 7. 권한 관리 · 사용자 역할 · 프로젝트별 접근 권한
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../AppContext'
import { Checkbox, Field, Modal, ROLES, soft } from '../components/ui'

const AVATAR = ['#C9D8F5', '#D3F0E6', '#FCE7C8', '#E5DBFF']

function Invite({ onClose, onDone }) {
  const [f, setF] = useState({ name: '', email: '', role: 'member' })
  const ok = f.name.trim() && /\S+@\S+\.\S+/.test(f.email)
  const submit = async (e) => {
    e?.preventDefault()
    if (!ok) return
    onDone(await api.users.invite(f))
  }
  return (
    <Modal title="사용자 초대" onClose={onClose} actions={<>
      <button className="btn ghost sm" onClick={onClose}>취소</button>
      <button className="btn sm" onClick={submit} disabled={!ok}>초대</button>
    </>}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Field label="이름" htmlFor="iv-name"><input id="iv-name" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="이메일" htmlFor="iv-mail"><input id="iv-mail" className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="역할" htmlFor="iv-role">
          <select id="iv-role" className="select" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            {Object.entries(ROLES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}
          </select>
        </Field>
      </form>
    </Modal>
  )
}

export default function Permissions() {
  const { projects, user: me, notify } = useApp()
  const [users, setUsers] = useState([])
  const [inviting, setInviting] = useState(false)
  const [created, setCreated] = useState(null)   // 초대 직후 한 번만 보여 주는 임시 비밀번호
  useEffect(() => { api.users.list().then(setUsers) }, [])

  const canEdit = me.role === 'admin'
  // 화면 먼저 바꾸고 · 실패하면 되돌림 · 성공하면 서버 값으로
  const update = async (u, patch) => {
    setUsers((us) => us.map((x) => (x.id === u.id ? { ...x, ...patch } : x)))
    try {
      const saved = await api.users.update(u.id, patch)
      setUsers((us) => us.map((x) => (x.id === u.id ? saved : x)))
    } catch (e) {
      setUsers((us) => us.map((x) => (x.id === u.id ? u : x)))
      notify(e.message)
    }
  }
  const toggleProject = (u, pid) => update(u, { projects: u.projects.includes(pid) ? u.projects.filter((x) => x !== pid) : [...u.projects, pid] })

  return (
    <>
      <div className="page-title">
        <h1>권한 관리</h1><span className="spacer" />
        {canEdit && <button className="btn sm" onClick={() => setInviting(true)}>+ 사용자 초대</button>}
      </div>

      <section className="card" style={{ overflowX: 'auto' }}>
        <table className="perm-table">
          <thead>
            <tr>
              <th>사용자</th>
              <th style={{ textAlign: 'left' }}>역할</th>
              {projects.map((p) => <th key={p.id}>{p.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {users.map((u, i) => {
              const r = ROLES[u.role]
              return (
                <tr key={u.id}>
                  <td>
                    <div className="perm-user">
                      <span className="avatar" style={{ background: AVATAR[i % 4] }}>{u.name[0]}</span>
                      <div><b>{u.name}</b><small>{u.email}</small></div>
                    </div>
                  </td>
                  <td style={{ textAlign: 'left' }}>
                    <select className="role-select" value={u.role} disabled={!canEdit || u.id === me.id} aria-label={`${u.name} 역할`}
                      onChange={(e) => update(u, { role: e.target.value })} style={{ color: r.color, backgroundColor: soft(r.color) }}>
                      {Object.entries(ROLES).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
                    </select>
                  </td>
                  {projects.map((p) => (
                    <td key={p.id}>
                      <Checkbox on={u.projects.includes(p.id)} label={`${u.name} · ${p.name} 접근`}
                        onChange={() => canEdit ? toggleProject(u, p.id) : notify('관리자만 바꿀 수 있어요')} />
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      {inviting && <Invite onClose={() => setInviting(false)} onDone={({ tempPassword, ...u }) => { setUsers((us) => [...us, u]); setInviting(false); setCreated({ ...u, tempPassword }) }} />}
      {created && (
        <Modal title={`${created.name}님을 초대했어요`} onClose={() => setCreated(null)}
          actions={<button className="btn sm" onClick={() => setCreated(null)}>확인</button>}>
          <p style={{ margin: '0 0 12px' }}>아래 정보를 본인에게 전달하세요. 임시 비밀번호는 지금 한 번만 보입니다.</p>
          <div className="card card-pad" style={{ fontFamily: 'monospace', lineHeight: 1.8 }}>
            아이디 {created.loginId}<br />임시 비밀번호 {created.tempPassword || '(목 데이터 모드 · 없음)'}
          </div>
        </Modal>
      )}
    </>
  )
}
