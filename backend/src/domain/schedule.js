// 일정 판정 · EVM 의 SPI(실제 진행률 ÷ 계획 진행률)를 Task 단위로 적용 · backend/src/domain/schedule.js 와 frontend/src/lib/schedule.js 는 같은 파일 (바꾸면 둘 다 · npm test 가 비교)
export const SPI_WARN = 0.8          // SPI 0.8 미만 = 진행 지연 (EVM 관례: 0.9 주의 · 0.8 위험)
export const MIN_ELAPSED = 0.25      // 기간의 25% 이상 지나야 SPI 판정 (초반 SPI 는 흔들림)
export const STALE_DAYS = 3          // 진행 중인데 3일 넘게 진행률이 그대로 = 정체
export const NEAR_CRITICAL = 2       // 여유 2일 이하 = 준주경로 (조금만 밀려도 주경로가 됨)
export const LOW_PROGRESS = 0.2      // 진행률이 이보다 낮으면 속도 외삽을 계획 남은 기간과 섞음

const DAY = 86400000
const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) }
export const addDays = (s, n) => new Date(utc(s) + n * DAY).toISOString().slice(0, 10)
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / DAY)
// 2000~2099년만 · 9999-12-31 같은 값은 날짜 계산이 10000년을 넘어 예측 전체가 깨짐
export const isDate = (s) => typeof s === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s
// shortcut: 공휴일은 평일로 셈, 공휴일 달력이 생기면 isWorkday 에서 빼기
export const isWorkday = (s) => { const d = new Date(utc(s)).getUTCDay(); return d !== 0 && d !== 6 }
// a~b 평일 수 (둘 다 포함 · b < a 면 0)
export function workdaysBetween(a, b) {
  const n = diffDays(a, b) + 1
  if (n <= 0) return 0
  let w = Math.floor(n / 7) * 5
  for (let d = addDays(a, Math.floor(n / 7) * 7); d <= b; d = addDays(d, 1)) if (isWorkday(d)) w++
  return w
}
// s 부터 세어 n 번째 평일 (s 가 평일이면 s 가 1번째 · n ≥ 1)
export function addWorkdays(s, n) {
  let d = s
  while (!isWorkday(d)) d = addDays(d, 1)
  d = addDays(d, Math.floor((n - 1) / 5) * 7)
  for (let r = (n - 1) % 5; r > 0;) { d = addDays(d, 1); if (isWorkday(d)) r-- }
  return d
}
const maxDate = (...ds) => ds.filter(Boolean).reduce((a, b) => (a > b ? a : b), null)
const minDate = (...ds) => ds.filter(Boolean).reduce((a, b) => (a < b ? a : b), null)
export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// state: done · hold(보류 · 예측 · 지연에서 빠짐) · notStarted · onTrack · behind(진행 지연) · overdue(마감 초과) · waiting(계획 시작이 지났지만 선행 미완료로 대기 · plannedState = 선행을 무시한 판정) · daysLate = 실제 초과 일수 · forecastLateDays = 예상 초과 일수
// byId(선택) = 같은 프로젝트 Task Map · 주면 선행의 실제 완료일로 실효 시작일(effectiveStart)을 잡고 선행 대기를 waiting 으로 구분
export function scheduleOf(task, projectStart, today, byId = null) {
  const startDate = addDays(projectStart, task.start)
  const dueDate = addDays(startDate, task.duration - 1)
  // 보류 Task 는 선행으로 치지 않음 (v1.1 로 미룬 일이 후행을 막지 않게)
  const preds = byId ? (task.dependsOn || []).map((d) => byId.get(d)).filter((x) => x && x.id !== task.id && x.status !== 'hold') : []
  // 속도는 일을 실제로 시작할 수 있었던 날부터 셈 · 마감(dueDate)은 계획 그대로라 늦은 건 daysLate · forecastLateDays 로 그대로 보임
  // 실제 착수일(startedAt · 담당자가 바빠 늦게 착수)도 반영 · 계획보다 이른 착수는 maxDate 라 계획 시작 그대로
  const startedOn = task.startedAt ? todayStr(new Date(task.startedAt)) : null
  const effectiveStart = maxDate(startDate, startedOn, ...preds.filter((x) => x.status === 'done' && x.completedAt).map((x) => addDays(todayStr(new Date(x.completedAt)), 1)))
  const base = { startDate, dueDate, effectiveStart, startDelayDays: diffDays(startDate, effectiveStart), planned: null, spi: null, forecastDate: null, forecastLateDays: null, daysLate: 0 }
  // 완료는 status 로만 판정 · 100% 인데 완료가 아니면(다시 연 Task · 마무리 중) 99% 로 봄
  const p = task.status === 'done' ? 1 : Math.min(task.progress || 0, 0.99)
  if (p >= 1) return { ...base, planned: 1, spi: 1, state: 'done' }
  if (task.status === 'hold') return { ...base, state: 'hold' }
  const lateDays = diffDays(dueDate, today)
  const elapsed = diffDays(effectiveStart, today) + 1     // 오늘 포함 지난 일수 (실효 시작일부터)
  // 실효 시작일이 오늘보다 뒤인데 이미 진행 중 (계획 시작이 reschedule 로 밀림 · 선행이 오늘 끝남) → notStarted 가 아니라 onTrack
  const started = p > 0 || task.status === 'doing' || task.status === 'review'
  const s = elapsed <= 0
    ? (lateDays > 0 ? { ...base, planned: 0, daysLate: lateDays, state: 'overdue' } : { ...base, planned: 0, state: started ? 'onTrack' : 'notStarted' })
    : judge(task, p, today, lateDays, base)
  if (s.state === 'notStarted' || task.status !== 'todo' || !preds.some((x) => x.status !== 'done')) return s
  return { ...s, state: 'waiting', plannedState: s.state, waitingFor: preds.filter((x) => x.status !== 'done').map((x) => x.id) }
}

function judge(task, p, today, lateDays, base) {
  // 평일 기준 (시뮬레이션 01-18 · 02-15 · 02-22 월요일마다 +4~9일) · 주말에만 잡힌 Task 는 주말 작업으로 보고 달력일
  const weekendOnly = workdaysBetween(base.startDate, base.dueDate) === 0
  const count = weekendOnly ? (a, b) => Math.max(0, diffDays(a, b) + 1) : workdaysBetween
  const durW = count(base.startDate, base.dueDate)
  const elapsedW = Math.max(1, count(base.effectiveStart, today))   // 오늘 포함
  const pastW = count(base.effectiveStart, addDays(today, -1))      // 오늘 뺌
  const planned = Math.min(1, elapsedW / durW)
  const spi = Math.round((p / planned) * 100) / 100
  // 속도의 분모 = 진행률이 반영된 날까지 · 오늘 진행률을 아직 안 올렸으면 오늘은 뺌 (월요일 아침이 금요일 저녁보다 하루 느려 보이지 않게)
  const updatedToday = !task.progressUpdatedAt || todayStr(new Date(task.progressUpdatedAt)) >= today
  const speedDays = updatedToday ? elapsedW : Math.max(1, pastW)
  // 지금 속도(진행률 ÷ 지난 평일)를 유지하면 끝나는 날 · 진행 0 이면 알 수 없음
  // 진행률 20% 미만은 10% 한 번 차이로 외삽 기간이 2배씩 바뀌어(시뮬레이션 01-21 +21일 → 다음 날 -21일) 계획대로 남은 기간과 진행률에 비례해 섞음
  const planNeed = Math.max(durW, pastW + Math.ceil(durW * (1 - p)))
  const w = Math.min(1, p / LOW_PROGRESS)
  const speedNeed = p > 0 ? speedDays / p : Infinity
  const need = Math.ceil(w * speedNeed + (1 - w) * planNeed)
  // 계획의 10배 넘게 걸릴 속도면 예상일 대신 '알 수 없음' (아주 작은 진행률이 날짜 범위를 넘지 않게) · 평일 need 를 주말 건너뛴 달력 날짜로
  const forecastDate = speedNeed <= durW * 10 ? (weekendOnly ? addDays(base.effectiveStart, need - 1) : addWorkdays(base.effectiveStart, need)) : null
  const forecastLateDays = forecastDate ? Math.max(0, diffDays(base.dueDate, forecastDate)) : null
  const out = { ...base, planned: Math.round(planned * 100) / 100, spi, forecastDate, forecastLateDays }
  if (lateDays > 0) return { ...out, daysLate: lateDays, state: 'overdue' }
  // 25% 는 오늘을 뺀 지난 날로 셈 · 시작 첫날 아침(아직 아무도 진행률을 못 올림)에 짧은 Task 가 지연으로 잡히지 않게
  if (pastW / durW >= MIN_ELAPSED && spi < SPI_WARN) return { ...out, state: 'behind' }
  return { ...out, state: 'onTrack' }
}

// ---------------------------------------------------------------- 선후 관계 (Finish-to-Start) · 예측 · 주경로(CPM)
// 선행이 먼저 오는 순서 · 순환에 걸린 Task 는 선후 관계를 무시하고 끝에 붙임
export function topoOrder(tasks) {
  const ids = new Set(tasks.map((t) => t.id))
  const preds = new Map(tasks.map((t) => [t.id, (t.dependsOn || []).filter((d) => ids.has(d) && d !== t.id)]))
  const done = new Set(), out = []
  let progressed = true
  while (progressed) {
    progressed = false
    for (const t of tasks) {
      if (!done.has(t.id) && preds.get(t.id).every((d) => done.has(d))) { done.add(t.id); out.push(t); progressed = true }
    }
  }
  return out.concat(tasks.filter((t) => !done.has(t.id)))
}

// 프로젝트 하나의 Task 로 예상 시작 · 종료 · 여유 · 주경로 계산
// 완료 = 계획 종료일에 끝난 것으로 봄 · 진행 중 = 지금 속도 예상일 · 시작 전 = max(계획 시작, 오늘, 선행 예상 종료 + 1)
export function forecastProject(tasks, projectStart, today) {
  tasks = tasks.filter((t) => t.status !== 'hold')   // 보류 = 프로젝트 종료 · 주경로에서 빠짐
  const order = topoOrder(tasks)
  const ids = new Set(tasks.map((t) => t.id))
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const f = new Map()
  for (const t of order) {
    const s = scheduleOf(t, projectStart, today, byId)
    const preds = (t.dependsOn || []).filter((d) => ids.has(d) && f.has(d))
    const afterPred = preds.length ? addDays(maxDate(...preds.map((d) => f.get(d).projectedEnd)), 1) : null
    const p = t.status === 'done' ? 1 : Math.min(t.progress || 0, 0.99)
    const remaining = Math.max(1, Math.ceil(t.duration * (1 - p)))
    let projectedStart, projectedEnd, workDays
    if (s.state === 'done') {
      // 실제 완료일이 있으면 그날 · 없으면(예전 데이터) 늦어도 오늘까지는 끝났다고 봄
      projectedStart = s.effectiveStart; workDays = 0
      projectedEnd = t.completedAt ? minDate(todayStr(new Date(t.completedAt)), today) : minDate(s.dueDate, today)
    } else if (p > 0 || t.status === 'doing' || t.status === 'review') {
      // 진행 중 = 실효 시작일(선행 실제 완료 다음 날)부터 · 선행이 늦어 늦게 시작한 Task 의 속도를 계획 시작일부터 세지 않게
      projectedStart = s.effectiveStart; workDays = remaining
      // 남은 일 하한도 judge 처럼 평일로 셈 · 달력일이면 금 → 월 사이 하한이 이틀 밀려 월요일 튐이 그대로 남음
      const durW = workdaysBetween(s.startDate, s.dueDate)
      const restEnd = (d) => (durW ? addWorkdays(d, Math.max(1, Math.ceil(durW * (1 - p)))) : addDays(d, remaining - 1))
      // 기간 25% 전에는 속도 대신 계획대로 남은 일 · judge 의 상태 판정처럼 오늘을 뺀 지난 평일로 셈 (토요일 착수 Task 가 월요일 아침 0일 일하고 속도로 넘어가지 않게)
      const rate = (durW ? workdaysBetween(s.effectiveStart, addDays(today, -1)) / durW : s.planned) >= MIN_ELAPSED ? s.forecastDate : maxDate(addDays(s.effectiveStart, t.duration - 1), restEnd(today))
      projectedEnd = maxDate(rate || restEnd(today), today)
      // 선행이 아직 안 끝나면 남은 일은 선행이 끝난 다음에야 할 수 있음
      if (afterPred && afterPred > today) projectedEnd = maxDate(projectedEnd, restEnd(afterPred))
      projectedEnd = maxDate(projectedEnd, restEnd(maxDate(s.effectiveStart, today)))
    } else {
      projectedStart = maxDate(s.startDate, today, afterPred)
      projectedEnd = addDays(projectedStart, t.duration - 1); workDays = t.duration
    }
    const plannedPredsEnd = preds.map((d) => [d, scheduleOf(tasks.find((x) => x.id === d), projectStart, today).dueDate])
    f.set(t.id, {
      id: t.id, title: t.title, status: t.status, state: s.state, dependsOn: preds, workDays, startDelayDays: s.startDelayDays,
      plannedStart: s.startDate, plannedEnd: s.dueDate, projectedStart, projectedEnd,
      slipDays: diffDays(s.dueDate, projectedEnd),
      // 기준선 (승인된 원래 계획) · 없으면 기준선 이후 추가된 Task
      baselineEnd: t.baselineStart == null ? null : addDays(projectStart, t.baselineStart + t.baselineDuration - 1),
      blockedBy: preds.filter((d) => f.get(d).state !== 'done'),
      conflicts: plannedPredsEnd.filter(([, end]) => end >= s.startDate).map(([d]) => d),   // 계획상 선행 마감 전에 시작
    })
  }
  const all = [...f.values()]
  const plannedEnd = maxDate(...all.map((x) => x.plannedEnd))
  const projectedEnd = maxDate(...all.map((x) => x.projectedEnd))
  for (const x of all) x.baselineSlipDays = x.baselineEnd ? diffDays(x.baselineEnd, x.projectedEnd) : null
  const baselineEnd = maxDate(...all.map((x) => x.baselineEnd).filter(Boolean))
  // 역방향: 늦은 종료(LF) = 후행들의 늦은 시작 − 1 중 가장 이른 날 · 후행 없으면 프로젝트 예상 종료
  // 늦은 시작(LS) = LF − 남은 작업일 + 1 (진행 중 Task 는 계획 기간이 아니라 남은 일만큼)
  const succ = new Map(all.map((x) => [x.id, []]))
  for (const x of all) for (const d of x.dependsOn) succ.get(d).push(x.id)
  for (const t of [...order].reverse()) {
    const x = f.get(t.id)
    const ls = (y) => (y.state === 'done' ? addDays(y.lateFinish, 1) : addDays(y.lateFinish, -(y.workDays - 1)))
    x.lateFinish = minDate(...succ.get(x.id).map((id) => addDays(ls(f.get(id)), -1))) || projectedEnd
    x.float = x.state === 'done' ? null : diffDays(x.projectedEnd, x.lateFinish)
    x.critical = x.state !== 'done' && x.float <= 0
    x.nearCritical = x.state !== 'done' && !x.critical && x.float <= NEAR_CRITICAL
  }
  return {
    plannedEnd, projectedEnd, slipDays: plannedEnd && projectedEnd ? diffDays(plannedEnd, projectedEnd) : 0,
    baselineEnd, baselineSlipDays: baselineEnd && projectedEnd ? diffDays(baselineEnd, projectedEnd) : null,
    // 기준선 대비 지금 계획 종료 · 마지막 Task 가 그대로면 0 이라 중간 Task 가 밀린 건 baselineSlippedTasks 로 보임
    baselinePlanSlipDays: baselineEnd && plannedEnd ? diffDays(baselineEnd, plannedEnd) : null,
    baselineSlippedTasks: all.filter((x) => x.baselineEnd && x.plannedEnd > x.baselineEnd).length,
    criticalPath: order.filter((t) => f.get(t.id).critical).map((t) => t.id),
    nearCritical: order.filter((t) => f.get(t.id).nearCritical).map((t) => t.id),
    tasks: order.map((t) => f.get(t.id)),
  }
}

// 연쇄 조정 (계획 기준 · 일 단위) · changes 를 적용하고 후행을 선후 관계에 맞게 뒤로만 밀기 · 완료 Task 는 안 움직임
// changes = [{ taskId, start?, duration? }] (start = 프로젝트 시작일부터 며칠째)
export function planReschedule(tasks, changes) {
  const next = new Map(tasks.map((t) => [t.id, { ...t }]))
  const asked = new Set(), warnings = []
  for (const c of changes) {
    const t = next.get(c.taskId)
    if (!t) throw new Error(`이 프로젝트에 없는 Task: ${c.taskId}`)
    if (asked.has(c.taskId)) throw new Error(`같은 Task 를 두 번 바꿀 수 없습니다: ${t.title}`)
    if (t.status === 'done') throw new Error(`완료된 Task 는 옮길 수 없습니다: ${t.title}`)
    if (c.start !== undefined && t.status !== 'todo') warnings.push({ taskId: t.id, reason: '이미 시작한 Task 의 시작일을 바꿈' })
    if (c.start !== undefined) t.start = c.start
    if (c.duration !== undefined) t.duration = c.duration
    asked.add(c.taskId)
  }
  for (const t of topoOrder([...next.values()])) {
    if (t.status === 'done') continue
    const minStart = Math.max(0, ...(t.dependsOn || []).filter((d) => next.has(d)).map((d) => next.get(d).start + next.get(d).duration))
    if (t.start < minStart) {
      if (asked.has(t.id) && changes.find((c) => c.taskId === t.id).start !== undefined) warnings.push({ taskId: t.id, reason: '요청한 시작일이 선행 Task 종료 전이라 뒤로 밀림' })
      else if (t.status !== 'todo') warnings.push({ taskId: t.id, reason: '이미 시작한 Task 의 계획 시작일이 선행 때문에 밀림 (진행 속도 판정이 바뀜)' })
      t.start = minStart
    }
  }
  const moves = tasks
    .map((t) => ({ before: t, after: next.get(t.id) }))
    .filter(({ before: b, after: a }) => b.start !== a.start || b.duration !== a.duration)
    .map(({ before: b, after: a }) => ({ taskId: b.id, title: b.title, from: { start: b.start, duration: b.duration }, to: { start: a.start, duration: a.duration }, cause: asked.has(b.id) ? 'requested' : 'pushed' }))
  return { moves, warnings, tasks: [...next.values()] }
}

// 진행 정체 일수 · 진행 중(doing)인데 진행률이 안 바뀐 날 수 (progressUpdatedAt 없으면 0)
export function staleDaysOf(task, today) {
  if (task.status !== 'doing' || !task.progressUpdatedAt) return 0
  return Math.max(0, diffDays(todayStr(new Date(task.progressUpdatedAt)), today))
}

// ---------------------------------------------------------------- 확률 예측 (몬테카를로)
// 남은 일에 무작위 배율을 곱해 runs 번 다시 계산 → P50 · P85 종료일 · 목표일 안에 끝날 확률
// 배율: 기본 삼각분포 0.85~1.0~1.45(평균 1.1배)와 완료 Task 의 실제/계획 기간 비율을 섞음 · 완료 n개면 실제 비중 n/(n+5) (3개만으로 확률이 0% 로 뒤집히지 않게 · 쌓일수록 실제를 따름)
export function simulateProject(tasks, projectStart, today, { runs = 500, targetDate = null, seed = 1 } = {}) {
  tasks = tasks.filter((t) => t.status !== 'hold')
  const base = forecastProject(tasks, projectStart, today)
  if (!base.projectedEnd) return null
  // 실제 기간 = 실효 시작일(선행 실제 완료 다음 날)부터 · 선행 대기 기간을 이 Task 의 느림으로 세지 않게
  const st = new Map(base.tasks.map((x) => [x.id, x.projectedStart]))
  const ratios = tasks.filter((t) => t.status === 'done' && t.completedAt)
    .map((t) => (diffDays(st.get(t.id), todayStr(new Date(t.completedAt))) + 1) / t.duration).filter((r) => r > 0)
  const rnd = mulberry32(seed)
  const tri = (a = 0.85, c = 1, b = 1.45) => { const u = rnd(); return u < (c - a) / (b - a) ? a + Math.sqrt(u * (b - a) * (c - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - c)) }
  const weight = ratios.length / (ratios.length + 5)
  const factor = () => (rnd() < weight ? ratios[Math.floor(rnd() * ratios.length)] : tri())
  const x = new Map(base.tasks.map((t) => [t.id, t]))
  const order = topoOrder(tasks)
  const ends = []
  for (let i = 0; i < runs; i++) {
    const end = new Map()
    for (const t of order) {
      const f = x.get(t.id)
      if (f.state === 'done') { end.set(t.id, f.projectedEnd); continue }
      const preds = f.dependsOn.filter((d) => end.has(d))
      const after = preds.length ? addDays(maxDate(...preds.map((d) => end.get(d))), 1) : null
      const inProgress = f.workDays < t.duration || t.status !== 'todo'
      let start, days
      if (inProgress) {
        // 진행 중 = 지금 속도 예측(projectedEnd)까지 남은 기간이 기준 · 선행 대기는 이번 회차의 선행 종료로 다시 계산
        const detAfter = preds.length ? addDays(maxDate(...preds.map((d) => x.get(d).projectedEnd)), 1) : null
        start = maxDate(today, after); days = diffDays(maxDate(today, detAfter), f.projectedEnd) + 1
      } else { start = maxDate(f.plannedStart, today, after); days = f.workDays }
      end.set(t.id, addDays(start, Math.max(1, Math.round(days * factor())) - 1))
    }
    ends.push(maxDate(...end.values()))
  }
  ends.sort()
  const pct = (q) => ends[Math.min(runs - 1, Math.floor(q * runs))]
  return {
    // 완료 Task 의 실제/계획 기간 평균 배율 · 예상 종료일(남은 일은 계획대로)과 확률(이 속도가 계속)이 다른 이유
    pace: ratios.length ? Math.round((ratios.reduce((a, r) => a + r, 0) / ratios.length) * 100) / 100 : null,
    runs, p50End: pct(0.5), p85End: pct(0.85),
    // 목표일까지 줄여야 할 일수 (확률이 0% 에 붙어 있어도 대응 효과가 숫자로 보이게) · 목표 없으면 null
    daysToCutP50: targetDate ? Math.max(0, diffDays(targetDate, pct(0.5))) : null,
    daysToCutP85: targetDate ? Math.max(0, diffDays(targetDate, pct(0.85))) : null,
    onTimeChance: targetDate ? Math.round((ends.filter((e) => e <= targetDate).length / runs) * 100) / 100 : null,
    basis: ratios.length ? `완료 Task ${ratios.length}개의 실제 비율 ${Math.round(weight * 100)}% + 기본 분포 (0.85~1.45배)` : '기본 분포 (남은 일의 0.85~1.45배)',
  }
}

// 재현되는 난수 (같은 데이터면 같은 확률 · 테스트 가능)
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
