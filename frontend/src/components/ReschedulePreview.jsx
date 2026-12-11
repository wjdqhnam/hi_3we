// 간트 드래그 일정 조정 미리보기 · 연쇄로 밀리는 Task · 예상 종료일 · 변경 이유 받아 적용
import { useState } from 'react'
import { api } from '../api'
import { useApp } from '../AppContext'
import { Modal } from './ui'
import { diffDays } from '../lib/schedule'

const md = (d) => d && `${+d.slice(5, 7)}/${+d.slice(8)}`
const range = (x) => `${md(x.startDate)} ~ ${md(x.endDate)} (${x.duration}일)`

export default function ReschedulePreview({ project, change, res, onClose }) {
  const { bump, notify } = useApp()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const r = reason.trim()
  const warn = Object.fromEntries((res.warnings || []).map((w) => [w.taskId, w.reason]))
  const { before, after } = res.plannedEnd || {}
  const over = project.targetDate && after ? diffDays(project.targetDate, after) : 0
  const pushed = res.moves.filter((m) => m.cause === 'pushed').length

  const apply = async () => {
    if (!r) return setErr('변경 이유를 적어 주세요')
    if (r.length > 500) return setErr('변경 이유는 500자 이하로 적어 주세요')
    setBusy(true); setErr('')
    try {
      // reason 은 지금 백엔드가 무시함 · 변경 이력 기능이 붙으면 그쪽에서 받음
      await api.projects.reschedule(project.id, { changes: [change], apply: true, expect: res.moves, reason: r })
      notify(`일정을 바꿨어요 · Task ${res.moves.length}개${pushed ? ` (연쇄 ${pushed}개)` : ''} · 이유: ${r}`)
      bump(); onClose()
    } catch (e) {
      if (e.status === 409) { notify('다른 사람이 먼저 바꿨어요 · 새로고침했어요. 다시 끌어서 조정해 주세요'); bump(); onClose() }
      else { setErr(e.message); setBusy(false) }
    }
  }

  return (
    <Modal title="일정 변경 미리보기" onClose={onClose} actions={<>
      <button className="btn ghost sm" onClick={onClose}>취소</button>
      <button className="btn sm" onClick={apply} disabled={busy || !res.moves.length || !r || r.length > 500}>{busy ? '적용 중…' : '적용'}</button>
    </>}>
      <div className="rs-preview">
        {!res.moves.length ? <p className="rs-empty">바뀌는 일정이 없어요 (선행 Task 때문에 원래 자리로 돌아감)</p> : (
          <ul className="rs-list">
            {res.moves.map((m) => (
              <li key={m.taskId} className={m.cause === 'pushed' ? 'rs-pushed' : ''}>
                <span className="rs-title">{m.title}<span className="rs-tag">{m.cause === 'pushed' ? '연쇄로 밀림' : '요청'}</span></span>
                <span className="rs-dates"><s>{range(m.from)}</s> → <b>{range(m.to)}</b></span>
                {warn[m.taskId] && <span className="rs-warn">⚠ {warn[m.taskId]}</span>}
              </li>
            ))}
          </ul>
        )}
        {before && (
          <p className="rs-end">
            계획 종료일 {md(before)} → <b>{md(after)}</b>{before !== after && ` (${diffDays(before, after) > 0 ? '+' : ''}${diffDays(before, after)}일)`}
          </p>
        )}
        {over > 0 && <p className="rs-alert" role="alert">목표일 {md(project.targetDate)}보다 {over}일 늦어져요</p>}
        <div className="field">
          <label htmlFor="rs-reason">변경 이유 (필수 · 500자 이하)</label>
          <textarea id="rs-reason" className="input" rows={2} maxLength={500} value={reason} autoFocus
            onChange={(e) => setReason(e.target.value)} placeholder="예: 고객 요청으로 DB 설계 범위 확대" />
        </div>
        {err && <p className="rs-alert" role="alert">{err}</p>}
      </div>
    </Modal>
  )
}
