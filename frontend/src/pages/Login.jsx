// 1. 로그인 · 아이디 / 비밀번호 (비밀번호는 서버에서 암호화해 저장)
import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useApp } from '../AppContext'
import { USE_MOCK } from '../api'
import { Field, Logo } from '../components/ui'

export default function Login() {
  const { user, login } = useApp()
  const nav = useNavigate()
  const loc = useLocation()
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={loc.state?.from || '/dashboard'} replace />

  const submit = async (e) => {
    e.preventDefault()
    if (!id || !pw) { setError('아이디와 비밀번호를 입력하세요'); return }
    setBusy(true); setError('')
    try {
      await login(id, pw)
      nav(loc.state?.from || '/dashboard', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <form className="card login-card" onSubmit={submit}>
        <div className="logo-wrap"><Logo size={48} /><h1>프로젝트 관리</h1></div>
        <Field label="아이디" htmlFor="login-id">
          <input id="login-id" className="input" value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" autoFocus />
        </Field>
        <Field label="비밀번호" htmlFor="login-pw">
          <input id="login-pw" className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        </Field>
        {error && <p className="form-error">{error}</p>}
        <button className="btn block" disabled={busy} style={{ marginTop: 6 }}>{busy ? '확인 중…' : '로그인'}</button>
        <div className="login-note">
          <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true"><rect x="0" y="6" width="12" height="8" rx="2" fill="var(--muted)" /><path d="M2.5 6V4a3.5 3.5 0 0 1 7 0v2" stroke="var(--muted)" strokeWidth="1.8" fill="none" /></svg>
          비밀번호는 암호화되어 저장
        </div>
        {USE_MOCK && <div className="hint">목 데이터 계정 · admin / admin1234</div>}
      </form>
    </div>
  )
}
