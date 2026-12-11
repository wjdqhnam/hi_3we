// DB 초기화 · data/pm.db 삭제 후 초기 데이터 다시 넣기 (npm run reset)
import fs from 'node:fs'
import { config } from './core/config.js'

try {
  for (const f of [config.dbPath, config.dbPath + '-wal', config.dbPath + '-shm']) fs.rmSync(f, { force: true })
} catch (e) {
  if (e.code !== 'EBUSY' && e.code !== 'EPERM') throw e
  console.error('DB 파일을 쓰는 중입니다 · 서버를 먼저 종료한 뒤 다시 실행하세요')
  process.exit(1)
}
const { seedIfEmpty } = await import('./core/db.js')
seedIfEmpty()
console.log(`초기화 완료 · ${config.dbPath}`)
