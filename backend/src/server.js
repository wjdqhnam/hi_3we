// 프로젝트 관리 시스템 · backend (Node.js · Express · SQLite)
import express from 'express'
import cors from 'cors'
import { config } from './core/config.js'
import { readFileSync } from 'node:fs'
import { db, seedIfEmpty } from './core/db.js'
import { takeSnapshots } from './services/index.js'
import { HttpError, requireAuth } from './core/auth.js'
import authRoutes from './routes/auth.js'
import projectRoutes from './routes/projects.js'
import taskRoutes from './routes/tasks.js'
import { docs as docRoutes, users as userRoutes } from './routes/users.js'
import { llm as llmRoutes, mcp as mcpRoutes } from './routes/settings.js'
import agentRoutes from './routes/agent.js'
import a2aRoutes, { agentCard } from './routes/a2a.js'
import bugRoutes from './routes/bugs.js'
import { sendDigestAlert } from './integrations/alert.js'

if (seedIfEmpty() && !config.production) console.log('개발용 초기 데이터를 넣었습니다 (시드 계정 · README 참고)')

// 일일 기록 · 시작할 때와 1시간마다 오늘 칸 갱신 (어제 칸은 어제 마지막 상태)
// 기록 뒤 어제 대비 나빠졌으면 알림 (하루 한 번 · alert.js)
function hourly() {
  try { takeSnapshots() } catch (e) { return console.error('일일 기록 실패', e.message) }
  sendDigestAlert().then((r) => r.sent && console.log('일정 알림 보냄')).catch((e) => console.error('일정 알림 실패', e.message))
}
hourly()
setInterval(hourly, 3600_000).unref()

const app = express()
app.disable('x-powered-by')
// 기본 보안 헤더 · Docker 에서는 nginx 도 붙이지만 백엔드를 바로 띄울 때도 빠지지 않게 (HSTS 는 HTTPS 응답에서만 브라우저가 따름)
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Strict-Transport-Security': 'max-age=31536000' })
  next()
})
if (config.trustProxy) app.set('trust proxy', Number(config.trustProxy) || config.trustProxy)   // 로그인 제한이 프록시 뒤 실제 IP 를 쓰게
app.use(cors({ origin: config.corsOrigin }))
app.use(express.json({ limit: '1mb' }))

const api = express.Router()
// 상태 확인 · 인증 없이 열려 있으므로 경로·설정값 같은 내부 정보는 넣지 않음
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
api.get('/health', (_req, res) => {
  let dbOk = false
  try { dbOk = db.prepare('SELECT 1 AS x').get().x === 1 } catch (e) { console.error('health · DB 응답 없음', e.message) }
  res.status(dbOk ? 200 : 503).json({ ok: dbOk, db: dbOk ? 'ok' : 'down', version, uptime: Math.round(process.uptime()) })
})
api.use('/auth', authRoutes)
api.use(requireAuth)                       // 아래는 모두 로그인 필요
api.use('/projects', projectRoutes)
api.use('/tasks', taskRoutes)
api.use('/docs', docRoutes)
api.use('/users', userRoutes)
api.use('/mcp', mcpRoutes)
api.use('/settings/llm', llmRoutes)
api.use('/agent', agentRoutes)
api.use('/bugs', bugRoutes)
api.use('/a2a', a2aRoutes)
app.use('/api', api)
app.get('/.well-known/agent-card.json', agentCard)   // A2A Agent Card · 공개

// 없는 경로
app.use((_req, _res, next) => next(new HttpError(404, '없는 API입니다', 'NOT_FOUND')))

// 오류 응답 형식 { message, code }
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'JSON 형식이 올바르지 않습니다', code: 'INVALID_JSON' })
  const status = err.status || 500
  if (status >= 500) console.error(err)
  res.status(status).json({ message: status >= 500 ? '서버 오류가 발생했습니다' : err.message, code: (status < 500 && err.code) || 'SERVER_ERROR', ...(status < 500 && err.field && { field: err.field }) })
})

app.listen(config.port, () => console.log(`backend · http://localhost:${config.port}/api`))
