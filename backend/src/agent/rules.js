// LLM 미설정 시 규칙 기반 응답 · 문장 패턴만 보고 tool을 호출 (frontend 목 에이전트와 같은 동작)
import { runTool } from './tools.js'

export function askRules({ message, user, project, projects }) {
  const text = message.trim()
  const ctx = { user, proposals: [] }
  const target = projects.find((p) => text.includes(p.name)) || project

  if (/task|태스크|작업|할 일/i.test(text) && /등록|추가|만들|생성/.test(text)) {
    const title = (text.match(/['"‘“]([^'"’”]+)['"’”]/) || [])[1]
    if (!title) return { reply: "등록할 Task 이름을 따옴표로 알려주세요.\n예) '로그인 API 개발' Task 등록해줘" }
    if (!target) return { reply: '어느 프로젝트에 등록할지 알려주세요.' }
    const due = (text.match(/마감[은는]?\s*([^\s.,]+)/) || [])[1]
    try { runTool('create_task', { projectId: target.id, title, due }, ctx) } catch (e) { return { reply: e.message } }
    return { reply: '아래 내용으로 Task를 등록할까요?', proposals: ctx.proposals }
  }

  if (/지연|밀린|늦은|마감.*(지난|초과)|위험/.test(text)) {
    const ds = runTool('find_delayed_tasks', { projectId: projects.find((p) => text.includes(p.name))?.id }, ctx)
    if (!ds.length) return { reply: '일정이 밀린 Task가 없어요.' }
    const why = (d) => [
      d.state === 'overdue' && `마감 ${d.daysLate}일 지남`,
      d.state === 'behind' && `진행 지연 (계획 대비 ${Math.round(d.spi * 100)}%)`,
      d.stale && `${d.staleDays}일째 진행률 그대로`,
      d.blocker && `막힘: ${d.blocker}`,
      d.waitingOn === 'review' && '검토 대기',
      d.waitingOn === 'predecessor' && `선행 미완료(${d.blockedBy.join(', ')})`,
      d.forecastDate && `예상 완료 ${d.forecastDate}`,
    ].filter(Boolean).join(' · ')
    const line = (d) => `· [${d.projectName}] ${d.title} · ${why(d)}`
    return { reply: `일정이 밀린 Task ${ds.length}개\n` + ds.slice(0, 8).map(line).join('\n') }
  }

  if (/새.*task|new|새로 올라온/i.test(text)) {
    const ts = runTool('get_new_tasks', {}, ctx)
    return { reply: ts.length ? `새로 올라온 Task ${ts.length}개\n` + ts.map((t) => `· ${t.title} (${t.status})`).join('\n') : '새로 올라온 Task가 없어요.' }
  }

  if (/진행|현황|상태|요약/.test(text) && target) {
    const ts = runTool('list_tasks', { projectId: target.id }, ctx)
    const cnt = (s) => ts.filter((t) => t.status === s).length
    return { reply: `${target.name} 진행률은 ${Math.round(target.progress * 100)}%예요.\n대기 ${cnt('대기')} · 진행 ${cnt('진행')} · 검토 ${cnt('검토')} · 완료 ${cnt('완료')}${cnt('보류') ? ` · 보류 ${cnt('보류')}` : ''}` }
  }

  const q = (text.match(/(.+?)\s*(문서|찾아|검색)/) || [])[1]
  if (q && /문서|찾아|검색/.test(text)) {
    const rs = runTool('search_docs', { q: q.replace(/['"]/g, '').trim() }, ctx)
    return { reply: rs.length ? rs.map((r) => `· ${r.folder}/${r.name}\n  ${r.snippet}`).join('\n') : '찾는 문서가 없어요.' }
  }

  return {
    reply: "LLM이 설정되지 않아 규칙 기반으로 답하고 있어요. (LLM 설정 화면에서 API Key 입력)\n· 프로젝트 A에 '로그인 API 개발' Task 등록해줘\n· 프로젝트 A 진행 현황 알려줘\n· 새로 올라온 Task 보여줘\n· 밀린 Task 알려줘",
  }
}
