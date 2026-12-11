// 버그 리포트 연동 · 임시 bug_service DB(가짜 제보 3건) + 시드 일정 DB · 읽기 전용 · 미리보기는 저장 안 함
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-bugs-'))
const bugDb = path.join(dir, 'bot.sqlite3')
const b = new DatabaseSync(bugDb)
b.exec('CREATE TABLE reports (id INTEGER PRIMARY KEY, status TEXT, result TEXT, jira_key TEXT, created REAL, resolved_at REAL)')
const res = (label, pri, masked) => JSON.stringify({ label, masked, score: { priority: pri, severity: 2 } })
b.prepare('INSERT INTO reports VALUES (?,?,?,?,?,?)').run(1, 'registered', res('버그', 'P1', '로그인하면 앱이 꺼져요\n자세한 내용'), 'BUG-1', 0, null)
b.prepare('INSERT INTO reports VALUES (?,?,?,?,?,?)').run(2, 'review', res('문의', 'P3', '비밀번호 바꾸는 법?'), null, 0, null)
b.prepare('INSERT INTO reports VALUES (?,?,?,?,?,?)').run(3, 'rejected', res('버그', 'P2', '반려된 제보'), null, 0, null)
b.close()
fs.writeFileSync(path.join(dir, 'releases.json'), JSON.stringify({ releases: [{ version: '9.0.0', date: '2026-12-14', status: '예정' }, { version: '8.0.0', date: '2026-11-01', status: '출시' }] }))

process.env.DB_PATH = path.join(dir, 'pm.db')
process.env.BUG_DB_PATH = bugDb
const { seedIfEmpty, get } = await import('../src/core/db.js')
const { openBugs, bugImpact, nextRelease } = await import('../src/integrations/bugs.js')
seedIfEmpty()

test('열린 버그만 · 문의 · 반려 제외 · 제목은 가린 본문 첫 줄', () => {
  const bugs = openBugs()
  assert.deepEqual(bugs.map((x) => x.id), [1])
  assert.equal(bugs[0].title, '로그인하면 앱이 꺼져요')
  assert.equal(nextRelease().version, '9.0.0')
})

test('미리보기 · 오래 걸리는 버그는 예상 종료일을 미루고 · 저장하지 않음', () => {
  const before = get('SELECT COUNT(*) AS n FROM tasks').n
  const r = bugImpact('p1', [{ bugId: 1, days: 40 }], '2026-12-10')
  assert.equal(r.bugsDoneBy, '2027-01-18')
  assert.equal(r.release.fixedInTime, false)
  assert.ok(r.after.projectedEnd > r.before.projectedEnd)
  assert.equal(get('SELECT COUNT(*) AS n FROM tasks').n, before)
  assert.throws(() => bugImpact('p1', [{ bugId: 2, days: 3 }]), /열린 버그가 아닙니다/)
})
