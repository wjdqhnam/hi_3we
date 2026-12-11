// SQLite · Node.js 내장 node:sqlite (별도 설치 · 빌드 없음)
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import bcrypt from 'bcryptjs'
import { config } from './config.js'
import { seed } from './seedData.js'
import { addDays, todayStr } from '../domain/schedule.js'

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true })
export const db = new DatabaseSync(config.dbPath)
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')

// hold = 보류 (v1.1 로 미룸 등 · 예측 · 지연 · 진행률에서 빠짐) · 예전 DB 는 아래에서 이 정의로 다시 만듦
function tasksDDL(name = 'tasks') {
  return `CREATE TABLE IF NOT EXISTS ${name} (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','review','done','hold')),
  assignee TEXT REFERENCES users(id) ON DELETE SET NULL,
  start INTEGER NOT NULL DEFAULT 0,
  duration INTEGER NOT NULL DEFAULT 3,
  progress REAL NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT 'user' CHECK (created_by IN ('user','agent')),
  is_new INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  progress_updated_at INTEGER,               -- 진행률이 마지막으로 바뀐 시각 · 진행 정체 감지
  completed_at INTEGER,                      -- 실제 완료 시각 (완료로 바꾼 순간 · 다시 열면 지움)
  blocker TEXT,                              -- 막힘 메모 · 확인한 원인 (완료하면 지움)
  blocker_at INTEGER,
  baseline_start INTEGER,                    -- 기준선 (승인된 원래 계획) · 일정을 조정해도 그대로
  baseline_duration INTEGER,
  started_at INTEGER                         -- 실제 착수 시각 (처음 진행 중 · 검토 · 진행률 > 0 · todo 로 돌려도 남김)
);`
}

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  login_id TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('admin','manager','member','viewer'))
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#2F6FEB',
  status TEXT NOT NULL DEFAULT '대기' CHECK (status IN ('대기','진행','검토','완료')),
  start_date TEXT NOT NULL,
  target_date TEXT,                          -- 목표일 (출시 · 마감 약속일)
  baseline_at INTEGER                        -- 기준선을 저장한 시각
);
CREATE TABLE IF NOT EXISTS project_members (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, user_id)
);
CREATE TABLE IF NOT EXISTS user_project_access (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, project_id)
);
${tasksDDL()}
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);`)

// 선후 관계 (Finish-to-Start) · task_id 는 depends_on 이 끝나야 시작 · Task 를 지우면 관계도 지워짐
db.exec(`
CREATE TABLE IF NOT EXISTS task_deps (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  depends_on TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, depends_on),
  CHECK (task_id != depends_on)
);
CREATE INDEX IF NOT EXISTS idx_task_deps_dep ON task_deps(depends_on);`)

// 매일 일정 상태 기록 · 어제 대비 변화(새로 밀림 · 해결 · 예상 종료일 변화)를 내기 위함
db.exec(`
CREATE TABLE IF NOT EXISTS schedule_snapshots (
  day TEXT NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  taken_at INTEGER NOT NULL,
  PRIMARY KEY (day, project_id)
);`)

// 예전 DB 파일 · 컬럼이 없으면 추가
const addCols = (table, defs) => {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name)
  for (const c of defs) if (!cols.includes(c.split(' ')[0])) db.exec(`ALTER TABLE ${table} ADD COLUMN ${c}`)
}
addCols('tasks', ['completed_at INTEGER', 'blocker TEXT', 'blocker_at INTEGER', 'baseline_start INTEGER', 'baseline_duration INTEGER'])
addCols('projects', ['target_date TEXT', 'baseline_at INTEGER'])
addCols('users', ['must_change_password INTEGER NOT NULL DEFAULT 0', 'password_changed_at INTEGER', 'token_version INTEGER NOT NULL DEFAULT 0'])
// 예전 DB 의 LLM 설정 (OpenRouter 등) → Claude API
try { db.prepare("UPDATE llm_settings SET provider = 'anthropic', model = 'claude-haiku-5-5', base_url = 'https://api.anthropic.com', api_key = '' WHERE provider != 'anthropic'").run() } catch { /* 테이블이 아직 없음 (새 DB) */ }
if (!db.prepare('PRAGMA table_info(tasks)').all().some((c) => c.name === 'progress_updated_at')) {
  db.exec('ALTER TABLE tasks ADD COLUMN progress_updated_at INTEGER')
  db.prepare('UPDATE tasks SET progress_updated_at = ?').run(Date.now())   // 기존 Task 가 한꺼번에 정체로 잡히지 않게 지금부터 셈
}
addCols('tasks', ['started_at INTEGER'])
// SQLite 는 CHECK 를 못 바꿈 → status 에 hold 가 없는 예전 tasks 는 새 정의로 옮겨 다시 만듦 (데이터 · 선후 관계 · 이력 그대로)
if (!db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tasks'").get().sql.includes("'hold'")) {
  const cols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name).join(', ')
  db.exec('PRAGMA foreign_keys = OFF')
  try {
    db.exec(`BEGIN; DROP TABLE IF EXISTS tasks_new; ${tasksDDL('tasks_new')}
      INSERT INTO tasks_new (${cols}) SELECT ${cols} FROM tasks; DROP TABLE tasks; ALTER TABLE tasks_new RENAME TO tasks;
      CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id); COMMIT;`)
  } catch (e) { db.exec('ROLLBACK'); throw e } finally { db.exec('PRAGMA foreign_keys = ON') }
}

db.exec(`
CREATE TABLE IF NOT EXISTS docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  folder TEXT NOT NULL,
  name TEXT,                                  -- NULL = 빈 폴더 표시용 행
  content TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  UNIQUE (project_id, folder, name)
);
CREATE TABLE IF NOT EXISTS llm_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),      -- 한 줄만 사용
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  base_url TEXT NOT NULL,
  api_key TEXT NOT NULL DEFAULT '',           -- 암호화된 값
  temperature REAL NOT NULL DEFAULT 0.3,
  use_in_agent INTEGER NOT NULL DEFAULT 1,
  allow_tools INTEGER NOT NULL DEFAULT 1,
  save_history INTEGER NOT NULL DEFAULT 0
);
DROP TABLE IF EXISTS mcp_agents;   -- 예전 DB · 연결 상태를 계산해서 보여 주게 바뀌어 안 씀 (routes/settings.js)
CREATE TABLE IF NOT EXISTS chat_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`)

// 변경 이력 · 누가 언제 무엇을 바꿨나 · task_id 는 FK 없음 (Task 를 지워도 이력은 남김) · user_id 'mcp' = MCP 서비스 계정
db.exec(`
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id TEXT,
  user_id TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}',
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_task ON activity(task_id, id);
CREATE INDEX IF NOT EXISTS idx_activity_project ON activity(project_id, id);`)

// ---------------------------------------------------------------- 헬퍼
export const all = (sql, ...p) => db.prepare(sql).all(...p)
export const get = (sql, ...p) => db.prepare(sql).get(...p)
export const run = (sql, ...p) => db.prepare(sql).run(...p)
// 안쪽 tx 는 바깥 tx 에 합쳐짐 (route 에서 서비스 호출 + 이력 기록을 한 트랜잭션으로)
let txDepth = 0
export function tx(fn) {
  if (txDepth) return fn()
  db.exec('BEGIN')
  txDepth++
  try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e } finally { txDepth-- }
}
export const newId = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

// ---------------------------------------------------------------- 처음 실행 시 초기 데이터
export function seedIfEmpty() {
  if (get('SELECT COUNT(*) AS n FROM users').n > 0) return false
  if (config.production) { seedAdminOnly(); return true }
  const now = Date.now()
  tx(() => {
    for (const u of seed.users) {
      run('INSERT INTO users (id, login_id, password_hash, name, email, role) VALUES (?,?,?,?,?,?)',
        u.id, u.loginId, bcrypt.hashSync(u.password, 10), u.name, u.email, u.role)
    }
    for (const p of seed.projects) {
      run('INSERT INTO projects (id, name, description, color, status, start_date) VALUES (?,?,?,?,?,?)',
        p.id, p.name, p.description, p.color, p.status, p.startDate)
      for (const m of p.members) run('INSERT INTO project_members VALUES (?,?)', p.id, m)
    }
    for (const u of seed.users) for (const pid of u.projects) run('INSERT INTO user_project_access VALUES (?,?)', u.id, pid)
    seed.tasks.forEach((t, i) => {
      run(`INSERT INTO tasks (id, project_id, title, description, status, assignee, start, duration, progress, created_by, is_new, created_at, progress_updated_at, completed_at, blocker, blocker_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        t.id, t.projectId, t.title, t.description || '', t.status, t.assignee || null, t.start, t.duration, t.progress, t.createdBy, 0, now - (seed.tasks.length - i) * 60000,
        now - (t.progressDaysAgo || 0) * 86400000,
        t.status === 'done' ? now - (t.doneDaysAgo || 0) * 86400000 : null, t.blocker || null, t.blocker ? now - 86400000 : null)
    })
    for (const t of seed.tasks) for (const d of t.dependsOn || []) run('INSERT INTO task_deps VALUES (?,?)', t.id, d)
    // 기준선 = 시드 계획 (baselineDuration 이 있으면 이미 한 번 늘어난 Task)
    for (const t of seed.tasks) run('UPDATE tasks SET baseline_start = ?, baseline_duration = ? WHERE id = ?', t.start, t.baselineDuration ?? t.duration, t.id)
    for (const p of seed.projects) run('UPDATE projects SET target_date = ?, baseline_at = ? WHERE id = ?', p.targetDate ?? null, now - 7 * 86400000, p.id)
    for (const s of seed.snapshots || []) run('INSERT INTO schedule_snapshots VALUES (?,?,?,?)', addDays(todayStr(), -1), s.projectId, JSON.stringify(s.data), now - 86400000)
    for (const p of seed.projects) {
      const groups = seed.docs[p.id] || [{ folder: '기획', files: [] }, { folder: '설계', files: [] }]
      for (const g of groups) {
        run('INSERT INTO docs (project_id, folder, name, content, updated_at) VALUES (?,?,NULL,\'\',?)', p.id, g.folder, now)
        for (const f of g.files) run('INSERT INTO docs (project_id, folder, name, content, updated_at) VALUES (?,?,?,?,?)', p.id, g.folder, f.name, f.content, now)
      }
    }
    seedSettings()
  })
  return true
}

function seedSettings() {
  const l = seed.llm
  run(`INSERT INTO llm_settings (id, provider, model, base_url, api_key, temperature, use_in_agent, allow_tools, save_history)
       VALUES (1,?,?,?,'',?,?,?,?)`, l.provider, l.model, l.baseUrl, l.temperature, +l.useInAgent, +l.allowTools, +l.saveHistory)
}

// 운영 · 데모 사용자·프로젝트 없이 관리자 1명 · ADMIN_PASSWORD 가 없으면 무작위 비밀번호 + 첫 로그인 때 변경 강제
function seedAdminOnly() {
  const fixed = config.adminPassword
  if (fixed && fixed.length < 12) throw new Error('ADMIN_PASSWORD 는 12자 이상이어야 합니다')
  const password = fixed || crypto.randomBytes(12).toString('base64url')
  tx(() => {
    run('INSERT INTO users (id, login_id, password_hash, name, email, role, must_change_password) VALUES (?,?,?,?,?,?,?)',
      'u1', 'admin', bcrypt.hashSync(password, 10), '관리자', 'admin@localhost', 'admin', fixed ? 0 : 1)
    seedSettings()
  })
  if (fixed) console.log('[최초 관리자] admin 계정을 만들었습니다 · 비밀번호는 ADMIN_PASSWORD')
  else console.log(`[최초 관리자] admin / ${password} · 이 비밀번호는 다시 표시되지 않습니다 · 첫 로그인 때 바꿔야 합니다`)
}

// 에이전트 쓰기 제안 · 승인 때 클라이언트 값 대신 여기 저장된 args 로 실행 (만료 30분 · 한 번만)
db.exec(`
CREATE TABLE IF NOT EXISTS agent_proposals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  args TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  used_at INTEGER
);`)
