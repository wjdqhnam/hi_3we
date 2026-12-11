// 9. MCP 연결 · 서버 주소 · 제공 Tool 목록 · Claude · GPT 연결 설정 예시 · 연결된 Agent
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../AppContext'
import { soft, StatusDot, Tabs } from '../components/ui'

// 연결 설정 예시 · 클라이언트마다 형식이 다르므로 실제 문서를 확인해 맞춘다
const configs = (url) => ({
  claude: {
    label: 'Claude Desktop',
    note: 'claude_desktop_config.json 에 추가 · 원격(HTTP) 서버는 mcp-remote 로 연결',
    lines: [
      ['{'],
      ['  ', ['k', '"mcpServers"'], ': {'],
      ['    ', ['k', '"pm"'], ': {'],
      ['      ', ['k', '"command"'], ': ', ['s', '"npx"'], ','],
      ['      ', ['k', '"args"'], ': [', ['s', '"mcp-remote"'], ', ', ['s', `"${url}"`], ']'],
      ['    }'],
      ['  }'],
      ['}'],
    ],
  },
  code: {
    label: 'Claude Code',
    note: '터미널에서 실행 · HTTP 방식 MCP 서버 등록',
    lines: [[['s', `claude mcp add --transport http pm-schedule ${url}`]]],
  },
  gpt: {
    label: 'ChatGPT',
    note: 'ChatGPT 설정 → 커넥터 → 사용자 지정 커넥터 추가 · 외부에서 접근 가능한 HTTPS 주소 필요',
    lines: [
      ['{'],
      ['  ', ['k', '"name"'], ': ', ['s', '"pm"'], ','],
      ['  ', ['k', '"url"'], ': ', ['s', '"https://<공개 주소>/mcp"'], ','],
      ['  ', ['k', '"auth"'], ': ', ['s', '"none"']],
      ['}'],
    ],
  },
})

const plain = (lines) => lines.map((ln) => ln.map((p) => (Array.isArray(p) ? p[1] : p)).join('')).join('\n')

export default function Mcp() {
  const { notify } = useApp()
  const [info, setInfo] = useState(null)
  const [tab, setTab] = useState('claude')
  const [err, setErr] = useState('')
  useEffect(() => { api.mcp.info().then(setInfo, (e) => setErr(e.message)) }, [])
  if (err) return <div className="empty">{err}</div>
  if (!info) return null

  const cfg = configs(info.url)
  const cur = cfg[tab]
  const copy = async () => {
    try { await navigator.clipboard.writeText(plain(cur.lines)); notify('복사했어요') } catch { notify('복사할 수 없어요') }
  }

  return (
    <>
      <div className="page-title"><h1>MCP 연결</h1></div>
      <div className="two-col">
        <div className="stack">
          <section className="card card-pad">
            <h2 className="card-title">MCP 서버<span className="spacer" />
              {info.running ? <StatusDot>실행 중</StatusDot> : <StatusDot color="var(--red)">중지</StatusDot>}
            </h2>
            <div className="field">
              <label htmlFor="mcp-url">주소</label>
              <input id="mcp-url" className="input mono" value={info.url} readOnly onFocus={(e) => e.target.select()} />
            </div>
          </section>

          <section className="card card-pad">
            <h2 className="card-title">제공 Tool<span className="spacer" /><span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 700 }}>{info.tools.length}개</span></h2>
            {info.tools.map((t) => (
              <div key={t.name} className="tool-row"><span className="mono">{t.name}</span><span>{t.description}</span></div>
            ))}
          </section>
        </div>

        <div className="stack">
          <section className="code-card">
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 14 }}>Claude · GPT 등 PC Agent 연결 설정</div>
            <div className="code-head">
              <Tabs items={Object.entries(cfg).map(([k, v]) => [k, v.label])} value={tab} onChange={setTab} />
              <button className="copy" onClick={copy}>복사</button>
            </div>
            <pre className="code-block">
              {cur.lines.map((ln, i) => (
                <div key={i}>{ln.map((p, j) => (Array.isArray(p) ? <span key={j} className={p[0]}>{p[1]}</span> : <span key={j}>{p}</span>))}</div>
              ))}
            </pre>
            <div className="note">{cur.note}</div>
          </section>

          <section className="card card-pad">
            <h2 className="card-title">연결된 Agent</h2>
            {info.agents.map((a) => (
              <div key={a.name} className="agent-row">
                <span className="dot" style={{ background: soft(a.color, 18) }}><i style={{ background: a.color }} /></span>
                {a.name}
                {a.lastCallAt !== undefined && <span className="agent-seen">{a.lastCallAt ? `마지막 호출 ${new Date(a.lastCallAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : '호출 기록 없음'}</span>}
                {a.connected ? <StatusDot>연결</StatusDot> : <StatusDot color="var(--muted)">끊김</StatusDot>}
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  )
}
