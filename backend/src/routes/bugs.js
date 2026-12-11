// 버그 리포트 연동 · 읽기 · 미리보기만 (저장하는 API 없음)
import { Router } from 'express'
import { assertProjectAccess } from '../core/auth.js'
import { config } from '../core/config.js'
import { check } from '../services/index.js'
import { isDate } from '../domain/schedule.js'
import { bugImpact, nextRelease, openBugs } from '../integrations/bugs.js'

const r = Router()

// GET /bugs · 열린 버그 + 다음 출시 · 연동 안 돼 있으면 available=false
r.get('/', (_req, res) => {
  if (!config.bugDbPath) return res.json({ available: false, reason: 'BUG_DB_PATH 없음', bugs: [], release: null })
  res.json({ available: true, release: nextRelease(), bugs: openBugs() })
})

// POST /bugs/impact · { projectId, picks: [{ bugId, days }], today? } → 고치는 데 그만큼 걸리면 예상 종료일 · 확률이 어떻게 바뀌나
r.post('/impact', (req, res) => {
  const b = req.body || {}
  check(typeof b.projectId === 'string' && b.projectId, 'projectId 는 필수입니다')
  check(b.today === undefined || isDate(b.today), 'today 는 YYYY-MM-DD 입니다')
  assertProjectAccess(req.user, b.projectId)
  res.json(bugImpact(b.projectId, b.picks, b.today))
})

export default r
