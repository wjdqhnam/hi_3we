// 오늘의 변화 · GET /tasks/digest · 지난 기록 대비 새로 밀림 · 더 나빠짐 · 해결 · 막힘 메모 변경 · 예상 종료일 변화
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../AppContext'
import { Badge } from './ui'

const md = (d) => d && `${+d.slice(5, 7)}/${+d.slice(8)}`
const KINDS = [
  ['newlyDelayed', '새로 밀림', 'var(--red)'],
  ['worsened', '더 나빠짐', 'var(--orange)'],
  ['resolved', '해결', 'var(--green)'],
  ['blockerChanged', '막힘', 'var(--orange)'],
]
// 더 나빠진 이유 · 서버 규칙: 마감 초과로 넘어감 또는 정체 시작
const why = (d) => (d.state === 'overdue' ? `마감 ${d.daysLate}일 초과` : d.stale ? '진행 정체' : '')

export default function DigestCard({ projectId, onOpen }) {
  const { version } = useApp()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    setData(null); setError(null)
    api.tasks.digest(projectId).then((d) => live && setData(d), (e) => live && setError(e.message || '불러오지 못했습니다'))
    return () => { live = false }
  }, [projectId, version])

  const changed = (data || []).filter((p) => p.projectedEndChange || KINDS.some(([k]) => p[k]?.length))
  const noHistory = (data || []).filter((p) => !p.since)

  return (
    <section className="card card-pad dg-card">
      <h2 className="card-title">오늘의 변화{changed[0]?.since && <small className="dg-since">{md(changed[0].since)} 기록 대비</small>}</h2>
      {error && <div className="dg-error">변화를 불러오지 못했습니다 · {error}</div>}
      {!error && !data && <div className="empty">불러오는 중…</div>}
      {data && !changed.length && <div className="empty">어제와 달라진 점이 없습니다</div>}
      {changed.map((p) => (
        <div key={p.projectId} className="dg-project">
          <div className="dg-head" role="button" tabIndex={0} onClick={() => onOpen(p.projectId)}
            onKeyDown={(e) => { if (e.key === 'Enter') onOpen(p.projectId) }}>
            <b>{p.projectName}</b>
            {p.projectedEndChange ? (
              <span className="dg-end" style={{ color: p.projectedEndChange > 0 ? 'var(--red)' : 'var(--green)' }}>
                예상 종료 {md(p.previousProjectedEnd)} → {md(p.projectedEnd)} ({p.projectedEndChange > 0 ? '+' : ''}{p.projectedEndChange}일)
              </span>
            ) : <span className="dg-end">예상 종료 {md(p.projectedEnd)} 그대로</span>}
          </div>
          {KINDS.flatMap(([k, label, color]) => (p[k] || []).map((d) => (
            <div key={k + d.id} className="dg-item" role="button" tabIndex={0} onClick={() => onOpen(p.projectId)}
              onKeyDown={(e) => { if (e.key === 'Enter') onOpen(p.projectId) }}>
              <Badge color={color}>{label}</Badge>
              <span className="dg-title">{d.title}</span>
              <span className="meta">{k === 'blockerChanged' ? (d.blocker ? d.blocker.split(' · ')[0] : '막힘 메모 지움') : k === 'worsened' ? why(d) : k === 'newlyDelayed' && d.daysLate > 0 ? `${d.daysLate}일 초과` : ''}</span>
            </div>
          )))}
        </div>
      ))}
      {data && noHistory.length > 0 && (
        <div className="dg-note">{noHistory.map((p) => p.projectName).join(' · ')} · 비교할 지난 기록이 없어 오늘부터 기록합니다</div>
      )}
    </section>
  )
}
