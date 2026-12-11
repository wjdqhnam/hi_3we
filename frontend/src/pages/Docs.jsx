// 6. 문서 · 기획 / 설계 md 문서 트리 + md viewer (react-markdown + remark-gfm)
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api } from '../api'
import { useApp } from '../AppContext'
import { atLeast, Tabs } from '../components/ui'

const Folder = () => <svg width="20" height="15" viewBox="0 0 20 15" aria-hidden="true"><path d="M0 1h8l3 3h9v11H0z" fill="var(--orange)" opacity=".85" /></svg>
const File = () => <svg width="12" height="15" viewBox="0 0 12 15" aria-hidden="true"><rect x="1" y="1" width="10" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>

export default function Docs() {
  const { user, projects, current, selectProject, notify } = useApp()
  const canEdit = atLeast(user, 'member')
  const [params, setParams] = useSearchParams()
  const term = params.get('q') || ''
  const [hits, setHits] = useState(null)        // 상단 검색 결과 · 모든 프로젝트
  const want = useRef(null)                     // 검색 결과에서 고른 문서 · 프로젝트가 바뀐 뒤 열기
  const [newName, setNewName] = useState(null)
  const [tree, setTree] = useState([])
  const [sel, setSel] = useState(null)          // { folder, name }
  const [q, setQ] = useState('')
  const [mode, setMode] = useState('view')
  const [draft, setDraft] = useState('')

  useEffect(() => {
    if (!current) return
    api.docs.tree(current.id).then((t) => {
      setTree(t)
      const first = t.flatMap((g) => g.files.map((f) => ({ folder: g.folder, name: f.name })))
      const w = want.current; want.current = null
      setSel(first.find((f) => w && f.folder === w.folder && f.name === w.name) || first.find((f) => f.name === 'API.md') || first[0] || null)
      setMode('view')
    })
  }, [current])

  useEffect(() => {
    if (!term) { setHits(null); return }
    api.docs.search(term).then(setHits, (e) => { setHits([]); notify(e.message) })
  }, [term, notify])
  const openHit = (h) => {
    setParams({})
    if (h.projectId === current?.id) { setSel({ folder: h.folder, name: h.name }); setMode('view') }
    else { want.current = h; selectProject(h.projectId) }
  }

  const doc = useMemo(() => tree.find((g) => g.folder === sel?.folder)?.files.find((f) => f.name === sel?.name), [tree, sel])
  useEffect(() => { setDraft(doc?.content || '') }, [doc])

  const filtered = tree.map((g) => ({
    ...g,
    files: g.files.filter((f) => !q || f.name.toLowerCase().includes(q.toLowerCase()) || f.content.toLowerCase().includes(q.toLowerCase())),
  }))

  const save = async () => {
    try {
      await api.docs.save(current.id, sel.folder, sel.name, draft)
      setTree((t) => t.map((g) => g.folder !== sel.folder ? g : { ...g, files: g.files.map((f) => f.name === sel.name ? { ...f, content: draft } : f) }))
      setMode('view')
      notify('문서를 저장했어요')
    } catch (e) { notify(e.message) }
  }
  // 새 문서 · 지금 고른 폴더(없으면 첫 폴더)에 만들고 바로 편집
  const create = async (e) => {
    e.preventDefault()
    const folder = sel?.folder || tree[0]?.folder || '기획'
    const name = /\.md$/i.test(newName.trim()) ? newName.trim() : `${newName.trim()}.md`
    if (tree.find((g) => g.folder === folder)?.files.some((f) => f.name === name)) return notify('같은 이름의 문서가 있어요')
    try {
      const content = `# ${name.replace(/\.md$/i, '')}\n`
      await api.docs.save(current.id, folder, name, content)
      setTree((t) => t.some((g) => g.folder === folder) ? t.map((g) => g.folder !== folder ? g : { ...g, files: [...g.files, { name, content }] }) : [...t, { folder, files: [{ name, content }] }])
      setSel({ folder, name }); setMode('edit'); setNewName(null)
    } catch (err) { notify(err.message) }
  }
  const pname = (id) => projects.find((x) => x.id === id)?.name || id

  return (
    <>
      <div className="page-title"><h1>문서</h1></div>
      {hits && (
        <section className="card card-pad" style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <h2 className="card-title" style={{ margin: 0 }}>'{term}' 검색 결과 {hits.length}건</h2>
            <span className="spacer" style={{ flex: 1 }} />
            <button className="btn ghost sm" onClick={() => setParams({})}>닫기</button>
          </div>
          {hits.map((h) => (
            <div key={`${h.projectId}/${h.folder}/${h.name}`} className="task-row" role="button" tabIndex={0} style={{ cursor: 'pointer' }}
              onClick={() => openHit(h)} onKeyDown={(e) => { if (e.key === 'Enter') openHit(h) }}>
              <span style={{ fontWeight: 500 }}>{h.name}</span>
              <span className="meta">{pname(h.projectId)} · {h.folder}{h.snippet ? ` · ${h.snippet.slice(0, 60)}` : ''}</span>
            </div>
          ))}
          {!hits.length && <div className="empty">찾은 문서가 없습니다</div>}
        </section>
      )}
      <div className="docs">
        <aside className="card doc-tree" aria-label="문서 목록">
          {filtered.map((g) => (
            <div key={g.folder}>
              <div className="doc-folder"><Folder />{g.folder}</div>
              {g.files.map((f) => {
                const on = sel?.folder === g.folder && sel?.name === f.name
                return (
                  <button key={f.name} className={`doc-file${on ? ' on' : ''}`} onClick={() => { setSel({ folder: g.folder, name: f.name }); setMode('view') }}>
                    <File />{f.name}
                  </button>
                )
              })}
              {!g.files.length && <div style={{ fontSize: 12, color: 'var(--muted)', padding: '4px 20px' }}>{q ? '검색 결과 없음' : '문서 없음'}</div>}
            </div>
          ))}
          {canEdit && (newName === null
            ? <button className="btn ghost sm" style={{ marginTop: 'auto' }} onClick={() => setNewName('')}>+ 새 문서</button>
            : <form onSubmit={create} style={{ marginTop: 'auto', display: 'flex', gap: 6 }}>
                <input className="input" autoFocus placeholder="파일 이름" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="새 문서 이름" maxLength={100} />
                <button className="btn sm" disabled={!newName.trim()}>만들기</button>
              </form>)}
          <input className="input" placeholder="이 프로젝트에서 찾기" value={q} onChange={(e) => setQ(e.target.value)} aria-label="이 프로젝트 문서 검색" style={{ marginTop: canEdit ? 8 : 'auto' }} />
        </aside>

        <section className="card viewer">
          <div className="viewer-head">
            <span>{sel ? `docs/${sel.folder}/${sel.name}` : 'docs/'}</span>
            <span className="spacer" />
            {doc && canEdit && <Tabs items={[['view', '미리보기'], ['edit', '편집']]} value={mode} onChange={setMode} />}
          </div>
          <div className="viewer-body">
            {!doc && <div className="empty">문서를 선택하세요</div>}
            {doc && mode === 'view' && (
              <article className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{doc.content}</ReactMarkdown></article>
            )}
            {doc && mode === 'edit' && (
              <>
                <textarea className="input" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="문서 내용" />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
                  <button className="btn ghost sm" onClick={() => { setDraft(doc.content); setMode('view') }}>취소</button>
                  <button className="btn sm" onClick={save}>저장</button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
