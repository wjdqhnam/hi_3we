// SQLite 온라인 백업 · data/backups/pm-YYYYMMDD-HHmm.db · 최근 KEEP 개만 유지 (서버가 돌고 있어도 안전)
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync, backup } from 'node:sqlite'
import { config } from '../src/core/config.js'

const KEEP = 14
const dir = path.join(path.dirname(config.dbPath), 'backups')

if (!fs.existsSync(config.dbPath)) {
  console.error(`DB 파일이 없습니다: ${config.dbPath}`)
  process.exit(1)
}
fs.mkdirSync(dir, { recursive: true })

const now = new Date()
const p = (n) => String(n).padStart(2, '0')
const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`
const target = path.join(dir, `pm-${stamp}.db`)

const src = new DatabaseSync(config.dbPath, { readOnly: true })
try {
  await backup(src, target)
} finally {
  src.close()
}

// 백업은 WAL 모드를 물려받음 → 파일 하나로 복사·복구할 수 있게 DELETE 모드로 바꾸고 열리는지 확인
const check = new DatabaseSync(target)
check.exec('PRAGMA journal_mode = DELETE')
const ok = check.prepare('PRAGMA quick_check').get().quick_check
const tables = check.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get().n
check.close()
if (ok !== 'ok') throw new Error(`백업 검사 실패: ${ok}`)

const old = fs.readdirSync(dir).filter((f) => /^pm-\d{8}-\d{4}\.db$/.test(f)).sort().reverse().slice(KEEP)
for (const f of old) fs.rmSync(path.join(dir, f))

console.log(`백업 완료: ${target} (테이블 ${tables}개${old.length ? ` · 오래된 백업 ${old.length}개 삭제` : ''})`)
