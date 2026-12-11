// 일정 알림 · 임시 DB(시드) + 로컬 웹훅 수신기 · 실패 시 날짜 저장 안 함 · 같은 날 한 번 · 첫날 · 좋아진 날은 안 보냄
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

process.env.DB_PATH = path.join(os.tmpdir(), `pm-alert-test-${process.pid}.db`)
process.env.ALERT_WEBHOOK_URL = 'http://127.0.0.1:4998/hook'
const { seedIfEmpty } = await import('../src/core/db.js')
const { sendDigestAlert, alertText } = await import('../src/integrations/alert.js')
const { todayStr } = await import('../src/domain/schedule.js')
seedIfEmpty()

test('웹훅 알림 · 실패 → 재시도 가능 · 성공 → 같은 날 다시 안 보냄', async () => {
  const got = []
  let status = 500
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { got.push(JSON.parse(b)); res.writeHead(status).end() }) })
  await new Promise((r) => srv.listen(4998, r))
  try {
    const today = todayStr()
    await assert.rejects(sendDigestAlert(today), /웹훅 응답 500/)
    status = 200
    const r = await sendDigestAlert(today)
    assert.equal(r.sent, true)
    assert.match(got.at(-1).text, /^\[일정 알림\]/)
    assert.equal((await sendDigestAlert(today)).reason, '오늘 이미 보냄')
    assert.equal(got.length, 2)
  } finally { srv.close() }
})

test('알릴 변화가 없으면 문구 없음', () => {
  assert.equal(alertText([{ projectName: 'X', note: '비교할 지난 기록이 없음' }], '2026-12-10'), null)
  assert.equal(alertText([{ projectName: 'X', newlyDelayed: [], worsened: [], resolved: [{ title: 'a' }], projectedEndChange: -2 }], '2026-12-10'), null)
})
