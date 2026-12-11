// 팀 업무량 · GET /tasks/workload · 담당자별 미완료 수 · 남은 2주 중 바쁜 날 · 지연 수
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../AppContext'
import { Badge, ProgressBar } from './ui'

export default function WorkloadCard({ projectId }) {
  const { version } = useApp()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    setRows(null); setError(null)
    api.tasks.workload(projectId)
      .then(async (ws) => {
        // 응답에 이름이 없을 때만 사용자 목록으로 바꿈 · 실패하면 id 그대로
        const users = ws.some((w) => !w.name) ? await api.users.list().catch(() => []) : []
        return ws.map((w) => ({ ...w, name: w.name || users.find((u) => u.id === w.userId)?.name || w.userId }))
      })
      .then((ws) => live && setRows(ws.filter((w) => w.openTasks > 0)), (e) => live && setError(e.message || '불러오지 못했습니다'))
    return () => { live = false }
  }, [projectId, version])

  const maxOpen = Math.max(1, ...(rows || []).map((w) => w.openTasks))
  const total = (rows || []).reduce((a, w) => a + w.openTasks, 0)
  // 과부하 · 나를 뺀 나머지 평균의 1.5배 이상이면 한 사람에게 몰린 것 (혼자일 땐 비교 대상이 없어 표시 안 함)
  const overloaded = (w) => rows.length > 1 && w.openTasks >= 2 && w.openTasks >= 1.5 * ((total - w.openTasks) / (rows.length - 1))

  return (
    <section className="card card-pad wl-card">
      <h2 className="card-title">팀 업무량<small className="wl-sub">미완료 · 앞으로 2주 중 바쁜 날 · 지연</small></h2>
      {error && <div className="wl-error">업무량을 불러오지 못했습니다 · {error}</div>}
      {!error && !rows && <div className="empty">불러오는 중…</div>}
      {rows && !rows.length && <div className="empty">맡은 미완료 Task가 없습니다</div>}
      {rows?.map((w) => {
        const hot = overloaded(w)
        return (
          <div key={w.userId} className={`wl-row${hot ? ' wl-hot' : ''}`}>
            <div className="wl-name">
              <b>{w.name}</b>
              {hot && <Badge color="var(--red)">과부하</Badge>}
            </div>
            <div className="wl-bars">
              <Bar label="미완료" value={w.openTasks} max={maxOpen} text={`${w.openTasks}개`} color={hot ? 'var(--red)' : 'var(--primary)'} />
              <Bar label="바쁜 날" value={w.busyDays} max={w.windowDays} text={`${w.busyDays}/${w.windowDays}일${w.overlapDays ? ` · 겹침 ${w.overlapDays}일` : ''}`} color="var(--purple)" />
              <Bar label="지연" value={w.delayedTasks} max={maxOpen} text={`${w.delayedTasks}개${w.staleTasks ? ` · 정체 ${w.staleTasks}` : ''}`} color="var(--orange)" />
            </div>
          </div>
        )
      })}
    </section>
  )
}

function Bar({ label, value, max, text, color }) {
  return (
    <div className="wl-bar">
      <span className="wl-lb">{label}</span>
      <ProgressBar value={Math.min(1, value / max)} color={color} height={8} />
      <span className="wl-num">{text}</span>
    </div>
  )
}
