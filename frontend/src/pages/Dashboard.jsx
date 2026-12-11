// 2. 대시보드 · 선택한 프로젝트 / 전체 진행사항 · 요약 타일 · 오늘의 변화 · 팀 업무량 · 프로젝트별 진행률 · 일정 지연 Task · 최근 Task
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api'
import { useApp } from '../AppContext'
import DigestCard from '../components/DigestCard'
import WorkloadCard from '../components/WorkloadCard'
import { Badge, DelayBadge, ProgressBar, soft, STATUS, Tabs } from '../components/ui'
import { diffDays, forecastProject, scheduleOf, simulateProject, STALE_DAYS, staleDaysOf, todayStr } from '../lib/schedule'
const PACE_TIP = '예상 종료일은 남은 일이 계획대로 간다고 본 날 · 확률은 지금까지 속도가 계속된다고 본 값'

export default function Dashboard() {
  const { projects, current, version, selectProject } = useApp()
  const [allTasks, setTasks] = useState([])
  const [scope, setScope] = useState('current')   // 사이드바에서 고른 프로젝트 · 또는 전체
  const nav = useNavigate()

  useEffect(() => { api.tasks.list().then(setTasks) }, [version])

  const shown = scope === 'all' || !current ? projects : [current]
  const tasks = allTasks.filter((t) => shown.some((p) => p.id === t.projectId))

  const count = (s) => tasks.filter((t) => t.status === s).length
  const today = todayStr()
  // 지연 Task · backend GET /tasks/delayed 와 같은 규칙 · 정렬도 같음 (초과 일수 큰 순 → SPI 낮은 순)
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const delayed = tasks
    .map((t) => { const p = projects.find((x) => x.id === t.projectId); return p && { ...t, project: p, s: scheduleOf(t, p.startDate, today, taskById) } })
    .filter((t) => t && (t.s.state === 'overdue' || t.s.state === 'behind' || staleDaysOf(t, today) >= STALE_DAYS))
    .sort((a, b) => b.s.daysLate - a.s.daysLate || (a.s.spi ?? 1) - (b.s.spi ?? 1))
  const tiles = [
    { label: '전체 Task', value: tasks.length, color: 'var(--primary)' },
    { label: '진행 중', value: count('doing') + count('review'), color: 'var(--green)' },
    { label: '새 Task (Agent)', value: tasks.filter((t) => t.isNew).length, color: 'var(--purple)' },
    { label: '일정 지연', value: delayed.length, color: 'var(--red)' },
  ]
  const recent = [...tasks]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0))
    .slice(0, 5)
  const pname = (id) => projects.find((p) => p.id === id)?.name

  return (
    <>
      <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <h1>{scope === 'all' || !current ? '전체 진행사항' : `${current.name} 진행사항`}</h1>
        {current && <Tabs items={[['current', current.name], ['all', '전체']]} value={scope} onChange={setScope} />}
      </div>

      <div className="stat-wrap"><div className="stat-grid">
        {tiles.map((t) => (
          <div key={t.label} className="card stat">
            <div className="ico" style={{ background: soft(t.color) }}><i style={{ background: t.color }} /></div>
            <div className="num">{t.value}</div>
            <div className="lb">{t.label}</div>
          </div>
        ))}
      </div></div>

      <div className="dg-grid">
        <DigestCard projectId={scope === 'all' || !current ? undefined : current.id} onOpen={(id) => { selectProject(id); nav('/gantt') }} />
        <WorkloadCard projectId={scope === 'all' || !current ? undefined : current.id} />
      </div>

      <section className="card card-pad" style={{ marginBottom: 18 }}>
        <h2 className="card-title">프로젝트별 진행률</h2>
        {shown.map((p) => (
          <div key={p.id} className="progress-row" role="button" tabIndex={0} style={{ cursor: 'pointer' }}
            onClick={() => { selectProject(p.id); nav('/gantt') }}>
            <span>{p.name}</span>
            <ProgressBar value={p.progress} color={p.color} />
            <span className="pct" style={{ color: p.color }}>{Math.round(p.progress * 100)}%</span>
            <ForecastLine all={allTasks} projectId={p.id} start={p.startDate} today={today} target={p.targetDate} />
          </div>
        ))}
      </section>

      <section className="card card-pad" style={{ marginBottom: 18 }}>
        <h2 className="card-title">일정 지연 Task</h2>
        {delayed.slice(0, 6).map((t) => (
          <div key={t.id} className="task-row" role="button" tabIndex={0} style={{ cursor: 'pointer' }}
            onClick={() => { selectProject(t.projectId); nav('/gantt') }}
            onKeyDown={(e) => { if (e.key === 'Enter') { selectProject(t.projectId); nav('/gantt') } }}>
            <span><DelayBadge s={t.s} /></span>
            <span style={{ fontWeight: 500 }}>{t.title}</span>
            <span className="meta">
              {t.project.name} · 마감 {md(t.s.dueDate)}{t.s.forecastLateDays > 0 ? ` · 예상 완료 ${md(t.s.forecastDate)}` : !t.progress ? ' · 시작 안 함' : ''}
            </span>
          </div>
        ))}
        {delayed.length > 6 && <div className="meta" style={{ paddingTop: 6 }}>외 {delayed.length - 6}개 · 에이전트에게 "밀린 Task 정리해 줘"라고 물어보세요</div>}
        {!delayed.length && <div className="empty">일정이 밀린 Task가 없습니다</div>}
      </section>

      <section className="card card-pad">
        <h2 className="card-title">최근 Task</h2>
        {recent.map((t) => {
          const st = t.isNew ? { label: 'NEW', color: 'var(--purple)' } : STATUS[t.status]
          return (
            <div key={t.id} className="task-row">
              <Badge color={st.color}>{st.label}</Badge>
              <span style={{ fontWeight: 500 }}>{t.title}</span>
              <span className="meta">{pname(t.projectId)}{t.createdBy === 'agent' ? ' · Agent' : ''}</span>
            </div>
          )
        })}
        {!recent.length && <div className="empty">Task가 없습니다</div>}
      </section>
    </>
  )
}

const md = (d) => d && `${+d.slice(5, 7)}/${+d.slice(8)}`

// 선후 관계 · 진행 속도로 본 예상 종료일
function ForecastLine({ all, projectId, start, today, target }) {
  // 몬테카를로 500회 · Task 목록(서버 응답)이 바뀔 때만 다시 계산
  const { f, chance } = useMemo(() => {
    const tasks = all.filter((t) => t.projectId === projectId)
    return { f: forecastProject(tasks, start, today), chance: target ? simulateProject(tasks, start, today, { targetDate: target }) : null }
  }, [all, projectId, start, today, target])
  if (!f.projectedEnd) return null
  // 목표일이 있으면 목표일 대비 · 없으면 계획 대비
  const late = target ? -diffDays(f.projectedEnd, target) : f.slipDays
  return (
    <small className="forecast-line" style={{ color: late > 0 ? 'var(--red)' : 'var(--muted)' }} title={PACE_TIP}>
      예상 종료 {md(f.projectedEnd)}{target ? ` · 목표 ${md(target)} ${late > 0 ? `${late}일 초과` : `여유 ${-late}일`}` : f.slipDays > 0 ? ` · ${f.slipDays}일 늦음` : ''}
      {chance && ` · 목표일 달성 ${Math.round(chance.onTimeChance * 100)}%${chance.pace != null ? ` (팀 속도 ${chance.pace}배)` : ''}`}
    </small>
  )
}
