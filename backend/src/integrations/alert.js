// 선제 알림 · 어제 대비 일정이 나빠졌으면 웹훅(Slack 호환 { text })으로 하루 한 번 보냄 · ALERT_WEBHOOK_URL 이 없으면 아무것도 안 함
import { config } from '../core/config.js'
import { get, run } from '../core/db.js'
import { dailyDigest } from '../services/index.js'
import { todayStr } from '../domain/schedule.js'

run('CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT)')

const md = (s) => (s ? s.slice(5).replace('-', '/') : '?')

// 알릴 만한 변화만 · 첫날(비교 기록 없음) · 좋아진 것만 있는 날은 보내지 않음
export function alertText(digest, today) {
  const lines = digest.filter((d) => !d.note && (d.newlyDelayed.length || d.worsened.length || d.projectedEndChange > 0)).map((d) => {
    const parts = []
    if (d.projectedEndChange > 0) parts.push(`예상 종료 ${md(d.previousProjectedEnd)} → ${md(d.projectedEnd)} (+${d.projectedEndChange}일)`)
    if (d.newlyDelayed.length) parts.push(`새로 밀림: ${d.newlyDelayed.map((t) => t.title).join(', ')}`)
    if (d.worsened.length) parts.push(`더 나빠짐: ${d.worsened.map((t) => t.title).join(', ')}`)
    if (d.resolved.length) parts.push(`해결: ${d.resolved.map((t) => t.title).join(', ')}`)
    return `• ${d.projectName}: ${parts.join(' · ')}`
  })
  return lines.length ? `[일정 알림] ${today} (어제 대비)\n${lines.join('\n')}` : null
}

// → { sent, reason, text? } · 보낸 날짜는 성공했을 때만 DB 에 저장 (재시작해도 같은 날 두 번 안 보냄 · 실패하면 다음 시간에 다시)
export async function sendDigestAlert(today = todayStr()) {
  if (!config.alertWebhookUrl) return { sent: false, reason: 'ALERT_WEBHOOK_URL 없음' }
  if (get("SELECT value FROM app_state WHERE key = 'alert_day'")?.value === today) return { sent: false, reason: '오늘 이미 보냄' }
  const text = alertText(dailyDigest({ today }), today)
  if (!text) return { sent: false, reason: '알릴 변화 없음' }
  const res = await fetch(config.alertWebhookUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`웹훅 응답 ${res.status}`)
  run("INSERT OR REPLACE INTO app_state VALUES ('alert_day', ?)", today)
  return { sent: true, reason: '보냄', text }
}
