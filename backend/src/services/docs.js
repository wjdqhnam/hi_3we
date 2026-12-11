// 프로젝트 문서
import { all, get, run, tx } from '../core/db.js'
import { check, inList } from './_shared.js'

export function docTree(projectId) {
  const rows = all('SELECT folder, name, content FROM docs WHERE project_id = ? ORDER BY id', projectId)
  const groups = new Map()
  for (const r of rows) {
    if (!groups.has(r.folder)) groups.set(r.folder, { folder: r.folder, files: [] })
    if (r.name !== null) groups.get(r.folder).files.push({ name: r.name, content: r.content })
  }
  return [...groups.values()]
}

export function saveDoc(projectId, { folder, name, content }) {
  check(typeof folder === 'string' && folder.trim(), 'folder 는 필수입니다')
  check(typeof name === 'string' && name.trim(), 'name 은 필수입니다')
  check(typeof content === 'string', 'content 는 문자열입니다')
  check(folder.length <= 100 && name.length <= 100, 'folder · name 은 100자 이하입니다', folder.length > 100 ? 'folder' : 'name')
  check(content.length <= 200_000, 'content 는 20만 자 이하입니다')
  check(!/[\\/]/.test(name) && !/[\\/]/.test(folder), 'folder · name 에 / 를 쓸 수 없습니다')
  const now = Date.now()
  tx(() => {
    if (!get('SELECT 1 FROM docs WHERE project_id = ? AND folder = ?', projectId, folder)) {
      run('INSERT INTO docs (project_id, folder, name, content, updated_at) VALUES (?,?,NULL,\'\',?)', projectId, folder, now)
    }
    const ex = get('SELECT id FROM docs WHERE project_id = ? AND folder = ? AND name = ?', projectId, folder, name)
    if (ex) run('UPDATE docs SET content = ?, updated_at = ? WHERE id = ?', content, now, ex.id)
    else run('INSERT INTO docs (project_id, folder, name, content, updated_at) VALUES (?,?,?,?,?)', projectId, folder, name, content, now)
  })
  return { folder, name, content }
}

export function searchDocs(q, projectIds, projectId) {
  check(typeof q === 'string' && q.trim(), 'q 는 필수입니다')
  check(projectId === undefined || projectId === null || typeof projectId === 'string', 'projectId 는 하나만 넣습니다')
  const where = ['name IS NOT NULL', "(name LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\')"]
  const like = `%${q.trim().replace(/[%_]/g, (m) => '\\' + m)}%`
  const params = [like, like]
  if (projectIds !== null) { where.push(`project_id IN (${inList(projectIds)})`); params.push(...projectIds) }
  if (projectId) { where.push('project_id = ?'); params.push(projectId) }
  const rows = all(`SELECT project_id, folder, name, content FROM docs WHERE ${where.join(' AND ')} ORDER BY id LIMIT 20`, ...params)
  const ql = q.trim().toLowerCase()
  return rows.map((r) => {
    const i = r.content.toLowerCase().indexOf(ql)
    const snippet = i < 0 ? r.content.slice(0, 80) : '...' + r.content.slice(Math.max(0, i - 30), i + ql.length + 30).replace(/\n/g, ' ') + '...'
    return { projectId: r.project_id, folder: r.folder, name: r.name, snippet }
  })
}
