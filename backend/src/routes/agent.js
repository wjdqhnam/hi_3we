// 4-8. 에이전트
import { Router } from 'express'
import { get, run, tx } from '../core/db.js'
import { canAccessProject, HttpError, requireRole, visibleProjectIds } from '../core/auth.js'
import { check, getProject, listProjects } from '../services/index.js'
import { PROPOSAL_TTL, runTool } from '../agent/tools.js'
import { readLlmSettings } from './settings.js'
import { askLlm, llmReady } from '../agent/llm.js'
import { askRules } from '../agent/rules.js'

const r = Router()

// 에이전트 한 번 답하기 · 웹 채팅(/agent/chat)과 A2A(/a2a)가 같이 씀 · Task 등록은 제안(proposal)만
export async function answerChat(user, { message, projectId, history }) {
  check(typeof message === 'string' && message.trim(), 'message 는 필수입니다')
  check(message.length <= 4000, 'message 는 4000자 이하입니다')
  check(history === undefined || (Array.isArray(history) && history.length <= 20), 'history 는 20개 이하 배열입니다')

  const project = projectId && canAccessProject(user, projectId) ? getProject(projectId) : null
  const settings = readLlmSettings()
  const ctx = { message: message.trim(), user, project }

  let result
  if (llmReady(settings)) {
    const safeHistory = (history || [])
      .filter((h) => ['user', 'assistant'].includes(h?.role) && typeof h.content === 'string')
      .map((h) => ({ role: h.role, content: h.content.slice(0, 4000) }))
    try {
      result = { ...(await askLlm(settings, { ...ctx, history: safeHistory })), mode: 'llm' }
    } catch (e) {
      throw new HttpError(503, `LLM 호출 실패: ${e.message}`, 'LLM_ERROR')
    }
  } else {
    result = { ...askRules({ ...ctx, projects: listProjects(visibleProjectIds(user)) }), mode: 'rule' }
  }

  if (settings.saveHistory) {
    const now = Date.now()
    run('INSERT INTO chat_logs (user_id, role, content, created_at) VALUES (?,?,?,?)', user.id, 'user', ctx.message, now)
    run('INSERT INTO chat_logs (user_id, role, content, created_at) VALUES (?,?,?,?)', user.id, 'assistant', result.reply, now)
  }
  return result
}

// POST /agent/chat · 에이전트 대화
r.post('/chat', async (req, res) => {
  try {
    res.json(await answerChat(req.user, req.body || {}))
  } catch (e) {
    // 5xx 는 오류 처리기가 문구를 가리므로 LLM 오류 문구는 여기서 그대로 보냄
    if (e.code === 'LLM_ERROR') return res.status(503).json({ message: e.message, code: e.code })
    throw e
  }
})

// 제안 꺼내기 · id 만 받음 · 만든 사람 본인 · 30분 안 · 한 번만 (used_at 표시는 호출한 tx 안에서)
function takeProposal(req) {
  const { id } = req.body || {}
  check(typeof id === 'string' && id, 'id 는 필수입니다 (제안 id)')
  const p = get('SELECT * FROM agent_proposals WHERE id = ? AND user_id = ?', id, req.user.id)
  if (!p) throw new HttpError(404, '제안을 찾을 수 없습니다', 'NOT_FOUND')
  if (p.used_at) throw new HttpError(409, '이미 처리된 제안입니다', 'PROPOSAL_USED')
  if (Date.now() - p.created_at > PROPOSAL_TTL) throw new HttpError(410, '만료된 제안입니다 · 다시 요청하세요', 'PROPOSAL_EXPIRED')
  run('UPDATE agent_proposals SET used_at = ? WHERE id = ?', Date.now(), id)
  return p
}

// POST /agent/approve {id} · 저장된 제안을 runTool 로 실행 (권한 검사도 지금 사용자 기준으로 다시) · 실패하면 used 표시도 되돌림
r.post('/approve', requireRole('member'), (req, res) => {
  const out = tx(() => {
    const p = takeProposal(req)
    try { return runTool(p.tool, JSON.parse(p.args), { user: req.user, proposals: [], approved: true }) }
    catch (e) { throw e.status ? e : new HttpError(403, e.message, 'FORBIDDEN') }
  })
  res.status(201).json(out)
})

// POST /agent/reject {id} · 제안 거부 (다시 승인 못 하게 used 표시)
r.post('/reject', (req, res) => {
  tx(() => takeProposal(req))
  res.status(204).end()
})

export default r
