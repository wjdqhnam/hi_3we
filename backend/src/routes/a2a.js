// A2A (Agent2Agent) · 다른 에이전트가 우리 에이전트에게 말을 거는 입구 · JSON-RPC message/send → answerChat
import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { answerChat } from './agent.js'

const { version } = await import('../../package.json', { with: { type: 'json' } }).then((m) => m.default)

// GET /.well-known/agent-card.json · 인증 없이 공개 (키·내부 정보 없음)
export function agentCard(req, res) {
  res.json({
    protocolVersion: '0.3.0',
    name: 'PM Schedule Agent',
    description: '개발 프로젝트 일정 관리 시스템의 에이전트예요. 프로젝트·Task·지연·업무량·완료 예상을 조회하고, Task 등록·수정은 제안만 해요(사람이 승인해야 반영).',
    url: `${req.protocol}://${req.get('host')}/api/a2a`,
    preferredTransport: 'JSONRPC',
    version,
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ['text/plain'],
    defaultOutputModes: ['text/plain', 'application/json'],
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer', description: 'PM Schedule 로그인 토큰 (POST /api/auth/login)' } },
    security: [{ bearer: [] }],
    skills: [
      { id: 'schedule-status', name: '일정 현황 조회', description: '프로젝트 목록, 지연 Task, 담당자별 업무량, 완료 예상일, 오늘의 요약', tags: ['project', 'schedule'], examples: ['지금 밀린 Task 알려줘', '이 프로젝트 언제 끝나?'] },
      { id: 'task-proposal', name: 'Task 등록·수정 제안', description: '등록·상태·진행률 변경을 제안으로 돌려줘요. 결과의 data 파트 proposals[].id 를 POST /api/agent/approve 로 승인해야 반영돼요.', tags: ['task'], examples: ["'로그인 API' Task 등록해줘"] },
    ],
  })
}

// 대화(contextId)별 앞선 대화 · 메모리에만 (서버를 다시 켜면 초기화)
// shortcut: 메모리 Map, 서버를 여러 대 띄우거나 재시작 뒤에도 이어야 하면 DB 로
const contexts = new Map()
const MAX_CONTEXTS = 500

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

const r = Router()

// POST /a2a · JSON-RPC 2.0 · message/send (A2A 0.3) · SendMessage (1.0 이름) 둘 다 받음
r.post('/', async (req, res) => {
  const { jsonrpc, id, method, params } = req.body || {}
  if (jsonrpc !== '2.0' || typeof method !== 'string') return res.json(rpcError(id, -32600, 'JSON-RPC 2.0 요청이 아닙니다'))
  if (!['message/send', 'SendMessage'].includes(method)) return res.json(rpcError(id, -32601, `지원하지 않는 메서드입니다: ${method}`))

  const msg = params?.message
  const text = (Array.isArray(msg?.parts) ? msg.parts : []).map((p) => (typeof p?.text === 'string' ? p.text : '')).join('\n').trim()
  if (!text) return res.json(rpcError(id, -32602, 'message.parts 에 text 가 필요합니다'))

  const contextId = typeof msg.contextId === 'string' && msg.contextId ? msg.contextId.slice(0, 100) : randomUUID()
  // 다른 사용자의 대화를 이어 보지 못하게 사용자 id 와 묶음
  const key = `${req.user.id}:${contextId}`
  const history = contexts.get(key) || []

  let result
  try {
    result = await answerChat(req.user, { message: text, history, projectId: params?.metadata?.projectId })
  } catch (e) {
    // 4xx · LLM 오류만 문구 그대로, 그 밖의 서버 오류는 내부 정보가 새지 않게 일반 문구로
    if (e.status < 500 || e.code === 'LLM_ERROR') return res.json(rpcError(id, e.status === 400 ? -32602 : -32603, e.message))
    console.error('a2a 처리 실패', e)
    return res.json(rpcError(id, -32603, '서버 오류가 발생했습니다'))
  }

  contexts.delete(key)
  contexts.set(key, [...history, { role: 'user', content: text }, { role: 'assistant', content: result.reply }].slice(-20))
  if (contexts.size > MAX_CONTEXTS) contexts.delete(contexts.keys().next().value)

  const parts = [{ kind: 'text', text: result.reply }]
  if (result.proposals?.length) parts.push({ kind: 'data', data: { proposals: result.proposals, approve: 'POST /api/agent/approve {id}' } })
  res.json({
    jsonrpc: '2.0', id,
    result: {
      kind: 'task', id: randomUUID(), contextId,
      // 제안이 있으면 사람 승인이 남았으므로 input-required
      status: { state: result.proposals?.length ? 'input-required' : 'completed', timestamp: new Date().toISOString() },
      artifacts: [{ artifactId: randomUUID(), name: 'reply', parts }],
      metadata: { mode: result.mode },
    },
  })
})

export default r
