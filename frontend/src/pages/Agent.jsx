// 8. 에이전트 · 전체 화면 채팅 · Agent가 만든 Task를 승인 / 취소
import { useEffect, useState } from 'react'
import { api } from '../api'
import AgentChat from '../components/AgentChat'
import { AgentIcon, StatusDot } from '../components/ui'

export default function Agent() {
  const [llm, setLlm] = useState(null)
  useEffect(() => { api.llm.get().then(setLlm).catch(() => setLlm(false)) }, [])
  const connected = llm && llm.useInAgent

  return (
    <div className="agent-page">
      <div className="page-title" style={{ marginBottom: 12 }}>
        <AgentIcon size={34} />
        <h1>에이전트</h1>
        {llm !== null && (connected
          ? <StatusDot>LLM 연결됨 · <span className="mono" style={{ fontWeight: 500 }}>{llm.model}</span></StatusDot>
          : <StatusDot color="var(--muted)">LLM 미설정</StatusDot>)}
      </div>
      <AgentChat full />
    </div>
  )
}
