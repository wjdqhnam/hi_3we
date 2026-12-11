// 4. 간트차트 · 작업별 기간 막대 · 진행률 채움 · 오늘 표시선 · 주말 음영 · 마감 초과(빗금) · 예상 완료일(점선) · 선후 관계 화살표 · 주경로
import { useEffect, useRef, useState } from 'react'
import { api, dayIndex } from '../api'
import { useApp } from '../AppContext'
import { atLeast, DelayBadge, STATUS } from '../components/ui'
import TaskModal from '../components/TaskModal'
import ReschedulePreview from '../components/ReschedulePreview'
import { addDays, diffDays, forecastProject, scheduleOf, simulateProject, todayStr } from '../lib/schedule'

const NAME_W = 180, HEAD_H = 46, ROW_H = 52
const BAR_COLOR = { done: 'var(--green)', doing: 'var(--primary)', review: 'var(--purple)', todo: 'var(--orange)', hold: 'var(--muted)' }
const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const PACE_TIP = '예상 종료일은 남은 일이 계획대로 간다고 본 날 · 확률은 지금까지 속도가 계속된다고 본 값'
const MAX_TAIL = 21   // 예상 완료일 점선 · 오늘 칸은 마감 뒤 최대 3주까지만 그림

export default function Gantt() {
  const { user, current, version, bump, notify, reloadProjects } = useApp()
  const [tasks, setTasks] = useState([])
  const [users, setUsers] = useState([])
  const [open, setOpen] = useState(null)
  const [ghost, setGhost] = useState(null)   // 드래그 중 { id, start, duration }
  const [pv, setPv] = useState(null)         // 미리보기 { change, res }
  const drag = useRef(null)
  const dragged = useRef(false)              // 드래그 직후 click 이 TaskModal 을 열지 않게
  const asking = useRef(false)

  useEffect(() => { if (current) api.tasks.list(current.id).then((ts) => setTasks([...ts].sort((a, b) => a.start - b.start))) }, [current, version])
  useEffect(() => { api.users.list().then(setUsers).catch(() => {}) }, [version])
  if (!current) return null

  const saveBaseline = async () => {
    try { await api.projects.baseline(current.id); bump(); reloadProjects(); notify('기준선을 저장했어요') } catch (e) { notify(e.message) }
  }

  const today = dayIndex(current.startDate)
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const sch = Object.fromEntries(tasks.map((t) => [t.id, scheduleOf(t, current.startDate, todayStr(), taskById)]))
  const fc = forecastProject(tasks, current.startDate, todayStr())
  const chance = simulateProject(tasks, current.startDate, todayStr(), { targetDate: current.targetDate })
  const crit = new Set(fc.criticalPath)
  const conflict = new Set(fc.tasks.flatMap((x) => x.conflicts.map((d) => `${d}>${x.id}`)))
  const row = Object.fromEntries(tasks.map((t, i) => [t.id, i]))
  // 예상 완료일(마지막 날) 칸 번호 · 마감 뒤 MAX_TAIL 일까지
  const tailEnd = (t) => {
    const f = sch[t.id].forecastDate
    return f && sch[t.id].forecastLateDays > 0 ? Math.min(diffDays(current.startDate, f), t.start + t.duration - 1 + MAX_TAIL) : null
  }
  const lastEnd = Math.max(0, ...tasks.map((t) => Math.max(t.start + t.duration, (tailEnd(t) ?? 0) + 1)))
  // 오늘 칸까지 보이되 마지막 Task 뒤로는 MAX_TAIL 일까지만 (오래된 프로젝트에서 칸이 수천 개가 되지 않게)
  const days = Math.max(14, lastEnd, Math.min(today + 2, lastEnd + MAX_TAIL))
  const start = new Date(current.startDate + 'T00:00:00')
  const dateOf = (i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  const col = (i) => `calc(${NAME_W}px + (100% - ${NAME_W}px) * ${i / days})`

  // 드래그 · 키보드 일정 조정 → 미리보기
  const canMove = (t) => atLeast(user, 'member') && t.status !== 'done'
  const preview = async (t, next) => {
    const change = { taskId: t.id }
    if (next.start !== t.start) change.start = addDays(current.startDate, next.start)
    if (next.duration !== t.duration) change.duration = next.duration
    if (Object.keys(change).length === 1 || asking.current) return
    asking.current = true
    try { setPv({ change, res: await api.projects.reschedule(current.id, { changes: [change] }) }) } catch (e) { notify(e.message) } finally { asking.current = false }
  }
  const onDown = (e, t) => {
    dragged.current = false
    if (!canMove(t) || e.button !== 0) return
    const dayW = (e.currentTarget.parentElement.getBoundingClientRect().width - NAME_W) / days
    drag.current = { t, dayW, x0: e.clientX, resize: !!e.target.closest('.rs-handle'), next: null }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e) => {
    const d = drag.current
    if (!d || (!d.next && Math.abs(e.clientX - d.x0) < 5)) return
    const n = Math.round((e.clientX - d.x0) / d.dayW)
    d.next = d.resize ? { start: d.t.start, duration: Math.max(1, d.t.duration + n) } : { start: Math.max(0, d.t.start + n), duration: d.t.duration }
    setGhost({ id: d.t.id, ...d.next })
  }
  const onUp = () => {
    const d = drag.current
    drag.current = null
    if (!d?.next) return
    dragged.current = true
    setGhost(null)
    preview(d.t, d.next)
  }
  const onCancel = () => { drag.current = null; setGhost(null) }
  const onKey = (e, t) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(t); return }
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || !canMove(t)) return
    e.preventDefault()
    const k = e.key === 'ArrowRight' ? 1 : -1
    preview(t, e.shiftKey ? { start: t.start, duration: Math.max(1, t.duration + k) } : { start: Math.max(0, t.start + k), duration: t.duration })
  }

  return (
    <>
      <div className="page-title">
        <h1>WBS 일정표</h1>
        {fc.projectedEnd && (
          <span className="forecast-note" title={`선후 관계와 지금 진행 속도로 계산한 예상 종료일\n${PACE_TIP}`}>
            예상 종료 {md(fc.projectedEnd)}{fc.slipDays > 0 ? ` · 계획보다 ${fc.slipDays}일 늦음` : ' · 계획대로'}
            {current.targetDate && ` · 목표 ${md(current.targetDate)}${diffDays(fc.projectedEnd, current.targetDate) < 0 ? ` (${-diffDays(fc.projectedEnd, current.targetDate)}일 초과)` : ` (여유 ${diffDays(fc.projectedEnd, current.targetDate)}일)`}`}
            {chance && ` · 85% 확률로 ${md(chance.p85End)}까지${chance.onTimeChance != null ? ` · 목표일 달성 ${Math.round(chance.onTimeChance * 100)}%${chance.onTimeChance < 0.1 && chance.daysToCutP85 ? ` · 목표까지 P85 기준 ${chance.daysToCutP85}일 단축 필요` : ''}` : ''}${chance.pace != null ? ` (팀 속도 ${chance.pace}배)` : ''}`}
            {fc.baselineEnd && ` · 기준선 대비 계획 ${fc.baselinePlanSlipDays > 0 ? '+' : ''}${fc.baselinePlanSlipDays}일 · 예측 ${fc.baselineSlipDays > 0 ? '+' : ''}${fc.baselineSlipDays}일${fc.baselineSlippedTasks ? ` (밀린 Task ${fc.baselineSlippedTasks}개)` : ''}`}
          </span>
        )}
        <span className="spacer" />
        <div className="legend">
          {Object.entries(STATUS).map(([k, s]) => <span key={k}><i style={{ background: BAR_COLOR[k] }} />{s.label}</span>)}
          <span><i className="legend-slip" />마감 초과</span>
          <span><i className="legend-forecast" />예상 완료까지</span>
          <span><i className="legend-critical" />주경로</span>
          <span><i className="legend-baseline" />기준선</span>
        </div>
        {atLeast(user, 'manager') && <button className="btn ghost sm" onClick={saveBaseline} title="지금 계획을 기준선으로 저장">기준선 저장</button>}
      </div>

      <section className="card gantt">
        <div className="gantt-grid" style={{ gridTemplateColumns: `${NAME_W}px repeat(${days}, minmax(34px, 1fr))` }}>
          <div className="gantt-head name">작업</div>
          {Array.from({ length: days }, (_, i) => {
            const d = dateOf(i)
            return (
              <div key={i} className={`gantt-head${i === today ? ' today' : ''}`}>
                {d.getDate()}<small>{WEEK[d.getDay()]}</small>
              </div>
            )
          })}

          {tasks.map((t) => (
            <Row key={t.id} t={t} s={sch[t.id]} days={days} dateOf={dateOf} onOpen={() => setOpen(t)} />
          ))}

          {/* 예상 완료일까지 점선 · 마감 초과 구간 빗금 · 막대 아래에 깔림 */}
          {tasks.map((t, i) => {
            const end = t.start + t.duration, top = HEAD_H + i * ROW_H + (ROW_H - 22) / 2
            const span = (from, to) => ({ top, left: `calc(${col(from)} - 3px)`, width: `calc((100% - ${NAME_W}px) * ${(to - from + 1) / days})` })
            const f = tailEnd(t)
            return (
              <div key={'x' + t.id}>
                {f !== null && <div className="gantt-forecast" style={span(end, f)} aria-hidden="true" />}
                {sch[t.id].state === 'overdue' && <div className="gantt-slip" style={span(end, Math.min(today, days - 1))} aria-hidden="true" />}
              </div>
            )
          })}

          {/* 선후 관계 화살표 · 선행 막대 끝 → 오른쪽 8px → 세로 → 후행 막대 시작 · 계획상 충돌이면 빨강 */}
          {tasks.flatMap((t) => (t.dependsOn || []).filter((d) => d in row).map((d) => {
            const p = tasks[row[d]], bad = conflict.has(`${d}>${t.id}`)
            const y1 = HEAD_H + row[d] * ROW_H + ROW_H / 2, y2 = HEAD_H + row[t.id] * ROW_H + ROW_H / 2
            const xa = `calc(${col(p.start + p.duration)} - 3px)`, xk = `calc(${col(p.start + p.duration)} + 5px)`, xb = `calc(${col(t.start)} + 3px)`
            const cls = `gantt-dep${bad ? ' bad' : ''}`
            return (
              <div key={`${d}>${t.id}`} aria-hidden="true">
                <div className={cls} style={{ top: y1, left: xa, width: 8, height: 0 }} />
                <div className={cls} style={{ top: Math.min(y1, y2), left: xk, width: 0, height: Math.abs(y2 - y1) }} />
                <div className={cls} style={{ top: y2, left: `min(${xk}, ${xb})`, width: `calc(max(${xk}, ${xb}) - min(${xk}, ${xb}))`, height: 0 }} />
                <div className={`gantt-dep-head${bad ? ' bad' : ''}`} style={{ top: y2 - 4, left: `calc(${xb} - 6px)` }} />
              </div>
            )
          }))}

          {/* 목표일 · 그날 끝 위치에 세로 점선 */}
          {current.targetDate && diffDays(current.startDate, current.targetDate) + 1 <= days && (
            <div className={`gantt-target${diffDays(current.startDate, current.targetDate) + 1 === days ? ' end' : ''}`} style={{ left: `calc(${col(diffDays(current.startDate, current.targetDate) + 1)} - 2px)` }} title={`목표일 ${current.targetDate}`}><span>목표</span></div>
          )}

          {/* 기준선 · 승인된 원래 계획이 지금 계획과 다르면 막대 아래 회색 선 */}
          {tasks.map((t, i) => t.baselineStart != null && (t.baselineStart !== t.start || t.baselineDuration !== t.duration) && (
            <div key={`bl-${t.id}`} className="gantt-baseline" title={`기준선 ${md(addDays(current.startDate, t.baselineStart))} ~ ${md(addDays(current.startDate, t.baselineStart + t.baselineDuration - 1))}`}
              style={{ top: HEAD_H + i * ROW_H + (ROW_H - 22) / 2 + 25, left: `calc(${col(t.baselineStart)} + 3px)`, width: `calc((100% - ${NAME_W}px) * ${t.baselineDuration / days} - 6px)` }} />
          ))}

          {/* 막대 · 그리드 위에 겹쳐 배치 */}
          {tasks.map((t, i) => {
            const c = BAR_COLOR[t.status]
            const v = t.status === 'done' ? 1 : t.progress || 0
            const mv = canMove(t), g = ghost?.id === t.id && ghost, top = HEAD_H + i * ROW_H + (ROW_H - 22) / 2
            return [
              g && (
                <div key={'g' + t.id} className="rs-ghost" aria-hidden="true"
                  style={{ top, left: `calc(${col(g.start)} + 3px)`, width: `calc((100% - ${NAME_W}px) * ${g.duration / days} - 6px)` }}>
                  {md(addDays(current.startDate, g.start))} ~ {md(addDays(current.startDate, g.start + g.duration - 1))}
                </div>
              ),
              <div key={t.id} className={`gantt-bar${mv ? ' rs-drag' : ''}`} role="button" tabIndex={0}
                aria-label={`${t.title} · ${md(addDays(current.startDate, t.start))}부터 ${t.duration}일${mv ? ' · ←/→ 하루 이동 · Shift+←/→ 기간 조정' : ''}`}
                onClick={() => { if (dragged.current) dragged.current = false; else setOpen(t) }}
                onKeyDown={(e) => onKey(e, t)}
                onPointerDown={(e) => onDown(e, t)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}
                title={tip(t, v, sch[t.id], fc.tasks.find((x) => x.id === t.id), crit.has(t.id), tasks)}
                style={{
                  top,
                  left: `calc(${col(t.start)} + 3px)`,
                  width: `calc((100% - ${NAME_W}px) * ${t.duration / days} - 6px)`,
                  background: `color-mix(in srgb, ${c} 22%, transparent)`,
                  outline: crit.has(t.id) ? '2px solid var(--text)' : t.isNew ? '2px solid var(--purple)' : 'none',
                  outlineOffset: -2,   // 안쪽에 그림 · 바깥으로 그리면 마지막 막대가 표 밖으로 넘쳐 잘림
                  cursor: mv ? 'grab' : 'pointer',
                  opacity: g || t.status === 'hold' ? 0.45 : 1,   // 보류 = 흐리게 (예측에서 빠짐)
                }}>
                <div className="fill" style={{ width: `${v * 100}%`, background: c }} />
                <div className="lb">{v > 0 ? `${Math.round(v * 100)}%` : ''}</div>
                {mv && <div className="rs-handle" title="끌어서 기간 조정" />}
              </div>,
            ]
          })}

          {today >= 0 && today < days && (
            <div className="gantt-today" style={{ top: HEAD_H, height: Math.max(tasks.length * ROW_H, ROW_H) - 8, left: `calc(${col(today)} + (100% - ${NAME_W}px) / ${days * 2})` }} />
          )}
        </div>
        {!tasks.length && <div className="empty">Task가 없습니다</div>}
      </section>
      {open && <TaskModal task={open} tasks={tasks} users={users} onClose={() => setOpen(null)} />}
      {pv && <ReschedulePreview project={current} change={pv.change} res={pv.res} onClose={() => setPv(null)} />}
    </>
  )
}

const md = (d) => d && `${+d.slice(5, 7)}/${+d.slice(8)}`
function tip(t, v, s, f, critical, tasks) {
  const name = (id) => tasks.find((x) => x.id === id)?.title || id
  const lines = [`${t.title} · ${Math.round(v * 100)}%`, `마감 ${md(s.dueDate)}`]
  if (t.status === 'hold') return [...lines, '보류 · 예상 종료 · 주경로 계산에서 빠짐'].join('\n')
  if (critical) lines.push('주경로 · 이 Task 가 밀리면 프로젝트 종료일도 밀림')
  else if (f?.nearCritical) lines.push(`준주경로 · 여유 ${f.float}일 (조금만 밀려도 주경로)`)
  if (t.blocker) lines.push(`막힘: ${t.blocker}`)
  if (f?.blockedBy.length) lines.push(`선행 미완료: ${f.blockedBy.map(name).join(', ')}`)
  if (f?.conflicts.length) lines.push(`계획 충돌: ${f.conflicts.map(name).join(', ')} 끝나기 전에 시작하도록 잡힘`)
  if (f && f.state !== 'done' && f.projectedEnd !== s.dueDate) lines.push(`예상 종료 ${md(f.projectedEnd)} (선후 관계 반영)`)
  if (s.state === 'overdue') lines.push(`마감 ${s.daysLate}일 지남`)
  if (s.spi !== null && s.state !== 'done') lines.push(`계획 대비 진행 ${Math.round(s.spi * 100)}% (계획 ${Math.round(s.planned * 100)}%)`)
  if (s.forecastLateDays > 0) lines.push(`지금 속도면 ${md(s.forecastDate)} 완료 예상`)
  return lines.join('\n')
}

function Row({ t, s, days, dateOf, onOpen }) {
  return (
    <>
      <div className="gantt-name">
        {t.isNew && <span className="badge badge-xs" style={{ color: 'var(--purple)', background: 'color-mix(in srgb, var(--purple) 15%, transparent)' }}>NEW</span>}
        <DelayBadge s={s} />
        <button type="button" onClick={onOpen} title="Task 편집" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}>{t.title}</button>
      </div>
      {Array.from({ length: days }, (_, i) => {
        const w = dateOf(i).getDay()
        return <div key={i} className={`gantt-cell${w === 0 || w === 6 ? ' weekend' : ''}`} />
      })}
    </>
  )
}
