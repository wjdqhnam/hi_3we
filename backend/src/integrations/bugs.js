// 버그 리포트(bug_service) 연동 · 그쪽 DB 를 읽기 전용으로만 엶 · 원본: 버그 = bug_service/Jira · 일정 = 이 DB
// 버그가 일정에 주는 영향은 자동 반영하지 않고 '만약에' 미리보기만 (P1~P4 는 사용자 영향이지 작업량이 아님 → 수정 기간은 사람이 넣음)
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { config } from '../core/config.js'
import { check, getProject, listTasks } from '../services/index.js'
import { diffDays, forecastProject, simulateProject, todayStr } from '../domain/schedule.js'

const OPEN = ['review', 'registered']   // 검토 대기 · Jira 등록됨 (rejected 제외)

function bugDb() {
  check(config.bugDbPath && fs.existsSync(config.bugDbPath), 'BUG_DB_PATH 가 없거나 파일이 없습니다 (backend/.env)')
  return new DatabaseSync(config.bugDbPath, { readOnly: true })
}

// 열린 버그 · 제목은 개인정보를 가린 본문(masked) 첫 줄만
export function openBugs() {
  const db = bugDb()
  try {
    const rows = db.prepare(`SELECT id, status, jira_key, result, created FROM reports
      WHERE status IN (${OPEN.map(() => '?').join(',')}) AND resolved_at IS NULL ORDER BY id`).all(...OPEN)
    return rows.map((r) => {
      let j = {}
      try { j = JSON.parse(r.result || '{}') } catch { /* 분석 전 */ }
      if (j.label && j.label !== '버그') return null
      const title = String(j.masked || '').split('\n').find((l) => l.trim())?.trim().slice(0, 60) || `제보 #${r.id}`
      return { id: r.id, status: r.status, jiraKey: r.jira_key, title, priority: j.score?.priority ?? null, severity: j.score?.severity ?? null, workImpact: j.score?.work_impact ?? null }
    }).filter(Boolean)
  } finally { db.close() }
}

// 다음 출시 (bug_service/data/releases.json · 같은 폴더 구조 가정)
export function nextRelease() {
  try {
    const f = path.join(path.dirname(config.bugDbPath), 'releases.json')
    const d = JSON.parse(fs.readFileSync(f, 'utf8'))
    return d.releases.filter((r) => r.status !== '출시').sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
  } catch { return null }
}

// 고른 버그를 '출시 전에 고칠 Task' 로 끼워 넣고 전후 비교 · 아무것도 저장하지 않음
// picks = [{ bugId, days }] · 오늘부터 고른 순서대로 차례로 고침 · 아직 안 끝난 마지막 Task(후행 없음)들이 마지막 버그를 기다림
// shortcut: 수정자 한 명이 차례로 고친다고 가정, 담당자별 병렬 수정이 필요하면 버그마다 담당자를 받아 줄을 나눌 것
export function withBugs(tasks, picks, projectStart, today) {
  const ids = picks.map((p) => `bug-${p.bugId}`)
  const hasSucc = new Set(tasks.flatMap((t) => t.dependsOn || []))
  const virtual = picks.map((p, i) => ({
    id: ids[i], title: p.title ?? `버그 #${p.bugId}`, status: 'todo', progress: 0, dependsOn: i ? [ids[i - 1]] : [],
    start: Math.max(0, diffDays(projectStart, today)), duration: p.days, baselineStart: null, baselineDuration: null,
  }))
  return tasks.map((t) => (!hasSucc.has(t.id) && t.status !== 'done' ? { ...t, dependsOn: [...(t.dependsOn || []), ids.at(-1)] } : t)).concat(virtual)
}

export function bugImpact(projectId, picks, today = todayStr()) {
  check(Array.isArray(picks) && picks.length > 0 && picks.length <= 20, 'picks 는 1~20개 배열입니다')
  for (const p of picks) check(Number.isInteger(p?.bugId) && Number.isInteger(p.days) && p.days >= 1 && p.days <= 60, '각 pick 은 { bugId: 정수, days: 1~60 } 입니다')
  check(new Set(picks.map((p) => p.bugId)).size === picks.length, '같은 버그를 두 번 넣을 수 없습니다')
  const open = new Map(openBugs().map((b) => [b.id, b]))
  for (const p of picks) check(open.has(p.bugId), `열린 버그가 아닙니다: #${p.bugId}`)
  const proj = getProject(projectId)
  const tasks = listTasks({ projectId })
  const calc = (ts) => {
    const f = forecastProject(ts, proj.startDate, today)
    const c = simulateProject(ts, proj.startDate, today, { targetDate: proj.targetDate })
    return { f, out: { projectedEnd: f.projectedEnd, p85End: c?.p85End ?? null, onTimeChance: c?.onTimeChance ?? null } }
  }
  const named = picks.map((p) => ({ ...p, title: open.get(p.bugId).title, priority: open.get(p.bugId).priority }))
  const after = calc(withBugs(tasks, named, proj.startDate, today))
  const bugsDoneBy = after.f.tasks.find((t) => t.id === `bug-${named.at(-1).bugId}`)?.projectedEnd ?? null
  const release = nextRelease()
  return {
    projectId, targetDate: proj.targetDate, today, note: '미리보기 · 저장하지 않음 · 실제 반영은 Task 등록(사람 승인)으로',
    bugs: named, bugsDoneBy,
    release: release && { version: release.version, date: release.date, fixedInTime: bugsDoneBy ? bugsDoneBy <= release.date : null },
    before: calc(tasks).out, after: after.out,
  }
}
