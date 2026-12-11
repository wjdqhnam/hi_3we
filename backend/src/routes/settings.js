// 4-6. MCP · 4-7. LLM 설정
import { Router } from 'express'
import { all, get, run } from '../core/db.js'
import { mcpSeen, requireRole } from '../core/auth.js'
import { llmReady } from '../agent/llm.js'
import { config } from '../core/config.js'
import { decrypt, encrypt, mask } from '../core/crypto.js'
import { check } from '../services/index.js'

// mcp 서버가 제공할 tool 목록 (API_SPEC.md 5장)
export const MCP_TOOLS = [
  { name: 'search_docs', description: '기획/설계 문서 검색' },
  { name: 'index_docs', description: '문서를 Qdrant 에 저장' },
  { name: 'read_doc', description: '문서 전체 읽기' },
  { name: 'create_doc', description: '문서 새로 만들기' },
  { name: 'update_doc', description: '문서 수정' },
  { name: 'list_projects', description: '프로젝트 목록' },
  { name: 'create_project', description: '프로젝트 만들기' },
  { name: 'list_tasks', description: '프로젝트 Task 목록' },
  { name: 'get_new_tasks', description: '새로 올라온 Task 읽기' },
  { name: 'create_task', description: 'Task 등록' },
  { name: 'update_task', description: 'Task 상태 · 담당자 · 일정 변경' },
  { name: 'list_users', description: '사용자 목록 (담당자 찾기)' },
  { name: 'find_delayed_tasks', description: '마감 초과 · 진행 지연 Task 찾기' },
  { name: 'get_workload', description: '담당자별 업무량' },
  { name: 'get_project_forecast', description: '프로젝트 예상 종료일 · 주경로' },
  { name: 'set_dependencies', description: 'Task 선행 관계 설정' },
  { name: 'preview_reschedule', description: '연쇄 일정 조정 미리보기' },
  { name: 'apply_reschedule', description: '연쇄 일정 조정 적용 (기록)' },
  { name: 'note_blocker', description: 'Task 막힘 메모' },
  { name: 'save_baseline', description: '기준선 저장 (기록)' },
  { name: 'set_target_date', description: '프로젝트 목표일 (기록)' },
  { name: 'get_daily_digest', description: '어제 대비 변화 요약' },
  { name: 'list_open_bugs', description: '버그 리포트 연동 · 열린 버그 · 다음 출시' },
  { name: 'preview_bug_impact', description: '버그를 고치면 출시 · 일정이 어떻게 되나 (미리보기)' },
  { name: 'get_task_history', description: 'Task 변경 이력 (누가 · 언제 · 무엇을)' },
  { name: 'get_project_activity', description: '프로젝트 변경 이력' },
]

export const PROVIDERS = ['anthropic']   // Claude API 만 사용

// ---------------------------------------------------------------- LLM 설정 읽기 (복호화된 키 포함 · 서버 안에서만 사용)
export function readLlmSettings() {
  const r = get('SELECT * FROM llm_settings WHERE id = 1')
  return {
    provider: r.provider, model: r.model, baseUrl: r.base_url, apiKey: decryptSafe(r.api_key),
    temperature: r.temperature, useInAgent: !!r.use_in_agent, allowTools: !!r.allow_tools, saveHistory: !!r.save_history,
  }
}
function decryptSafe(v) {
  try { return decrypt(v) } catch { return '' }   // APP_SECRET 이 바뀌면 복호화 실패 → 키 다시 입력
}

// MCP 서버가 살아 있는지 · 응답만 오면 실행 중으로 본다
async function pingMcp() {
  try {
    await fetch(config.mcpUrl, { method: 'GET', signal: AbortSignal.timeout(1500) })
    return true
  } catch {
    return false
  }
}

export const mcp = Router()

// GET /mcp · MCP 연결 정보
mcp.get('/', requireRole('admin'), async (_req, res) => {
  res.json({
    url: config.mcpPublicUrl,
    running: await pingMcp(),
    tools: MCP_TOOLS,
    // MCP 서버는 같은 토큰 하나로 붙어서 Claude · ChatGPT 중 누가 불렀는지는 구분 못 함 → 외부는 한 줄 · 10분 안에 호출 있으면 연결
    agents: [
      { name: '시스템 내 Agent', color: '#7C5CFF', connected: !!llmReady(readLlmSettings()) },
      { name: '외부 Agent (Claude · ChatGPT 등)', color: '#F59F00', connected: !!mcpSeen.at && Date.now() - mcpSeen.at < 10 * 60_000, lastCallAt: mcpSeen.at },
    ],
  })
})

export const llm = Router()

// GET /settings/llm · LLM 설정 (API Key 마스킹)
llm.get('/', requireRole('admin'), (_req, res) => {
  const s = readLlmSettings()
  // envKey = backend/.env 에 ANTHROPIC_API_KEY 가 있음 (화면에 저장한 키보다 우선)
  res.json({ ...s, apiKey: mask(s.apiKey), envKey: !!process.env.ANTHROPIC_API_KEY })
})

// PUT /settings/llm · LLM 설정 저장
llm.put('/', requireRole('admin'), (req, res) => {
  const b = req.body || {}
  check(PROVIDERS.includes(b.provider), `provider 는 ${PROVIDERS.join(' · ')} 중 하나입니다`)
  check(typeof b.model === 'string' && b.model.trim(), 'model 은 필수입니다')
  check(/^claude-[a-z0-9-]+$/.test(b.model.trim()), 'model 은 Claude 모델 id 입니다 (예: claude-haiku-5-5)')
  check(b.apiKey === undefined || typeof b.apiKey === 'string', 'apiKey 는 문자열입니다')

  // 비어 있거나 마스킹 값(••••)이면 기존 키 유지
  const keepKey = !b.apiKey || b.apiKey.startsWith('••••')
  const stored = keepKey ? get('SELECT api_key FROM llm_settings WHERE id = 1').api_key : encrypt(b.apiKey.trim())

  run(`UPDATE llm_settings SET provider = ?, model = ?, base_url = ?, api_key = ?, temperature = ?,
       use_in_agent = ?, allow_tools = ?, save_history = ? WHERE id = 1`,
    'anthropic', b.model.trim(), 'https://api.anthropic.com', stored, 0,   // base_url · temperature 는 안 씀 (SDK 기본 주소 · 최신 모델은 temperature 거부)
    b.useInAgent === false ? 0 : 1, b.allowTools === false ? 0 : 1, b.saveHistory ? 1 : 0)
  res.json({ ok: true })
})
