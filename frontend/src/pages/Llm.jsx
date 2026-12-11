// 10. LLM 설정 · Claude API · 모델 · API Key → DB(llm_settings) 저장 · 키는 backend/.env 의 ANTHROPIC_API_KEY 가 우선
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../AppContext'
import { Field, Toggle } from '../components/ui'

// 고를 수 있는 Claude 모델 · 목록에 없는 id 는 직접 입력
const MODELS = [
  ['claude-haiku-5-5', 'Claude Haiku 5.5 (기본 · 가장 빠르고 저렴)'],
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (더 정확)'],
  ['claude-opus-5-5', 'Claude Opus 5.5 (가장 정확 · 비쌈)'],
]

export default function Llm() {
  const { notify } = useApp()
  const [f, setF] = useState(null)
  const [showKey, setShowKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)

  const [err, setErr] = useState('')
  useEffect(() => { api.llm.get().then(setF, (e) => setErr(e.message)) }, [])
  if (err) return <div className="empty">{err}</div>
  if (!f) return null

  const set = (patch) => { setF({ ...f, ...patch }); setDirty(true) }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api.llm.save(f)
      setDirty(false)
      notify('LLM 설정을 저장했어요')
      setF(await api.llm.get())
    } catch (err) {
      notify(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-title"><h1>LLM 설정</h1></div>
      <div className="two-col" style={{ gridTemplateColumns: 'minmax(340px, 1.7fr) minmax(280px, 1fr)' }}>
        <form className="card card-pad form-grid" onSubmit={save}>
          <h2 className="card-title" style={{ margin: 0 }}>Agent가 사용할 Claude</h2>
          <Field label="모델" htmlFor="llm-model">
            <input id="llm-model" className="input mono" list="llm-models" value={f.model} onChange={(e) => set({ model: e.target.value })} />
            <datalist id="llm-models">{MODELS.map(([id, lb]) => <option key={id} value={id}>{lb}</option>)}</datalist>
          </Field>
          <p className="llm-key-note">
            {f.envKey ? 'API 키: backend/.env 의 ANTHROPIC_API_KEY 를 쓰는 중 (아래 칸보다 우선)' : 'API 키: backend/.env 에 ANTHROPIC_API_KEY 를 넣거나 아래 칸에 저장하세요. 둘 다 없으면 규칙 기반으로만 답합니다.'}
          </p>
          <Field label="API Key (선택)" htmlFor="llm-key">
            <div className="key-wrap">
              <input id="llm-key" className="input mono" type={showKey ? 'text' : 'password'} value={f.apiKey} autoComplete="off"
                placeholder="sk-ant-..."
                onFocus={() => f.apiKey.startsWith('••••') && set({ apiKey: '' })}
                onChange={(e) => set({ apiKey: e.target.value })} />
              <button type="button" onClick={() => setShowKey((s) => !s)}>{showKey ? '숨기기' : '보기'}</button>
            </div>
          </Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12 }}>
            {dirty && <span style={{ fontSize: 13, color: 'var(--muted)' }}>저장하지 않은 변경</span>}
            <button className="btn" style={{ width: 120 }} disabled={busy}>{busy ? '저장 중…' : '저장'}</button>
          </div>
        </form>

        <div className="stack">
          <section className="card card-pad">
            <h2 className="card-title">저장 위치</h2>
            <div className="db-illust">
              <svg width="84" height="70" viewBox="0 0 84 70" aria-hidden="true">
                <path d="M2 14 v40 a40 12 0 0 0 80 0 v-40" fill="color-mix(in srgb, var(--primary) 12%, transparent)" stroke="var(--primary)" strokeWidth="2" />
                <ellipse cx="42" cy="14" rx="40" ry="12" fill="#fff" stroke="var(--primary)" strokeWidth="2" />
              </svg>
              <span className="mono">llm_settings</span>
              <span>DB 테이블에 저장</span>
              <span>Agent가 이 설정으로 동작</span>
            </div>
          </section>
          <section className="card card-pad">
            <h2 className="card-title" style={{ marginBottom: 6 }}>옵션</h2>
            {[['useInAgent', 'Agent에서 사용'], ['allowTools', 'Tool 호출 허용'], ['saveHistory', '대화 기록 저장']].map(([k, lb]) => (
              <div key={k} className="option-row">{lb}<Toggle on={!!f[k]} label={lb} onChange={(v) => set({ [k]: v })} /></div>
            ))}
          </section>
        </div>
      </div>
    </>
  )
}
