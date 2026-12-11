// 비밀번호 변경 · forced = 초대받은 임시 비밀번호 계정 (닫을 수 없음)
import { useState } from 'react'
import { api } from '../api'
import { useApp } from '../AppContext'
import { Field, Modal } from './ui'

// 길이 · 확인만 미리 봄 · 흔한 비밀번호 · 아이디 포함 검사는 서버(backend/src/core/password.js)가 문구로 알려 줌
const MIN = 15
const ruleError = (cur, next, again) =>
  [...next].length < MIN ? `${MIN}자 이상으로 정해 주세요 (띄어쓰기를 넣은 문장도 됩니다)`
    : new TextEncoder().encode(next).length > 72 ? '너무 깁니다 (영문 72자 · 한글 24자 이내)'
      : next === cur ? '현재 비밀번호와 다르게 정해 주세요'
        : next !== again ? '새 비밀번호 확인이 다릅니다' : null

export default function PasswordModal({ forced, onClose }) {
  const { user, login, logout, notify } = useApp()
  const [f, setF] = useState({ cur: '', next: '', again: '' })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const invalid = ruleError(f.cur, f.next, f.again)

  const submit = async (e) => {
    e.preventDefault()
    if (!f.cur || invalid) return setErr(invalid || '현재 비밀번호를 입력해 주세요')
    setBusy(true); setErr(null)
    try {
      await api.auth.changePassword(f.cur, f.next)
      // 서버가 기존 토큰을 모두 폐기 → 새 비밀번호로 다시 로그인 (mustChangePassword 도 새로 받음)
      await login(user.loginId, f.next)
      notify('비밀번호를 바꿨어요')
      onClose()
    } catch (e2) { setErr(e2.message); setBusy(false) }
  }

  return (
    <Modal title={forced ? '비밀번호를 새로 정해 주세요' : '비밀번호 변경'} onClose={forced ? () => {} : onClose} actions={<>
      {forced
        ? <button type="button" className="btn ghost sm" onClick={logout}>로그아웃</button>
        : <button type="button" className="btn ghost sm" onClick={onClose}>취소</button>}
      <button type="submit" form="pw-form" className="btn sm" disabled={busy}>변경</button>
    </>}>
      {forced && <p className="pw-note">관리자가 만든 임시 비밀번호로 로그인했어요. 계속하려면 비밀번호를 바꿔 주세요.</p>}
      <form id="pw-form" className="pw-form" onSubmit={submit}>
        <p className="pw-note">현재 비밀번호를 한 번 더 확인해요. 자리를 비운 사이 다른 사람이 열린 화면으로 비밀번호를 바꾸지 못하게 하기 위해서예요.</p>
        <Field label="현재 비밀번호" htmlFor="pw-cur"><input id="pw-cur" type={show ? 'text' : 'password'} className="input" autoComplete="current-password" value={f.cur} onChange={set('cur')} autoFocus /></Field>
        <Field label="새 비밀번호 (15자 이상 · 기억하기 쉬운 문장 추천)" htmlFor="pw-next"><input id="pw-next" type={show ? 'text' : 'password'} className="input" autoComplete="new-password" value={f.next} onChange={set('next')} /></Field>
        <Field label="새 비밀번호 확인" htmlFor="pw-again"><input id="pw-again" type={show ? 'text' : 'password'} className="input" autoComplete="new-password" value={f.again} onChange={set('again')} /></Field>
        <label className="pw-show"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> 비밀번호 보기</label>
        {err && <p className="pw-err" role="alert">{err}</p>}
      </form>
    </Modal>
  )
}
