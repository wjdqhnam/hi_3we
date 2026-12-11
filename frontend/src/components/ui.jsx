// 기본 컴포넌트 · svg-components/build.py · pm_design.py 의 컴포넌트를 React로 옮긴 것
import { useEffect } from 'react'

export const STATUS = {
  todo: { label: '대기', color: 'var(--orange)' },
  doing: { label: '진행', color: 'var(--primary)' },
  review: { label: '검토', color: 'var(--purple)' },
  done: { label: '완료', color: 'var(--green)' },
  hold: { label: '보류', color: 'var(--muted)' },   // 예측 · 진행률에서 빠짐 · 칸반은 아래 접이식 영역
}
export const PROJECT_STATUS_COLOR = { 대기: 'var(--orange)', 진행: 'var(--primary)', 검토: 'var(--purple)', 완료: 'var(--green)' }
export const ROLES = {
  admin: { label: '관리자', color: 'var(--red)' },
  manager: { label: '매니저', color: 'var(--purple)' },
  member: { label: '멤버', color: 'var(--primary)' },
  viewer: { label: '뷰어', color: 'var(--muted)' },
}
// 역할이 min 이상인지 · backend auth.js 의 순서와 같음
const RANK = ['viewer', 'member', 'manager', 'admin']
export const atLeast = (user, min) => RANK.indexOf(user?.role) >= RANK.indexOf(min)

// 색 + 투명도 15% 배경 (CSS 변수도 지원)
export const soft = (color, pct = 15) => `color-mix(in srgb, ${color} ${pct}%, transparent)`

export function Logo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      <defs><linearGradient id="lg-logo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4C8DFF" /><stop offset="1" stopColor="#2F6FEB" /></linearGradient></defs>
      <rect width="30" height="30" rx="9" fill="url(#lg-logo)" />
      <path d="M8.1 21 L15 9 L21.9 21 Z" fill="#fff" />
    </svg>
  )
}

export function AgentIcon({ size = 28 }) {
  const r = 14, k = r * 0.65, c = 14
  const d = `M${c} ${c - k} l${k * .28} ${k * .72} ${k * .72} ${k * .28} -${k * .72} ${k * .28} -${k * .28} ${k * .72} -${k * .28} -${k * .72} -${k * .72} -${k * .28} ${k * .72} -${k * .28} z`
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" style={{ flex: 'none' }}>
      <defs><linearGradient id="lg-agent" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7C5CFF" /><stop offset="1" stopColor="#2F6FEB" /></linearGradient></defs>
      <circle cx={c} cy={c} r={r} fill="url(#lg-agent)" />
      <path d={d} fill="#fff" />
    </svg>
  )
}

export function Badge({ color, children, style }) {
  return <span className="badge" style={{ color, background: soft(color), ...style }}>{children}</span>
}

export function ProgressBar({ value, color, height = 10 }) {
  return (
    <div className="progress" style={{ height }}>
      {value > 0 && <div style={{ width: `${Math.round(value * 100)}%`, background: color }} />}   {/* 0 이면 안 그림 · 최소 폭(10px) 점이 남아 값이 있는 것처럼 보임 */}
    </div>
  )
}

export function StatusDot({ color = 'var(--green)', children }) {
  return <span className="status-dot" style={{ color }}>{children}</span>
}

export function Toggle({ on, onChange, label }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`toggle${on ? ' on' : ''}`} onClick={() => onChange(!on)} />
}

export function Checkbox({ on, onChange, label }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} className={`checkbox${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
      {on && <svg width="14" height="10" viewBox="0 0 14 10"><path d="M1.5 5l3.5 3.5 7.5-7.5" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </button>
  )
}

export function Tabs({ items, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((it) => {
        const [v, lb] = Array.isArray(it) ? it : [it, it]
        return <button key={v} role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{lb}</button>
      })}
    </div>
  )
}

export function Field({ label, children, htmlFor }) {
  return <div className="field"><label htmlFor={htmlFor}>{label}</label>{children}</div>
}

export function AvatarGroup({ names = [], max = 3 }) {
  const cols = ['#C9D8F5', '#D3F0E6', '#FCE7C8', '#E5DBFF']
  return (
    <div className="avatar-group">
      {names.slice(0, max).map((n, i) => <span key={i} className="avatar-sm" style={{ background: cols[i % 4] }} title={n}>{n?.[0]}</span>)}
      {names.length > max && <span className="avatar-sm" style={{ background: 'var(--field)' }}>+{names.length - max}</span>}
    </div>
  )
}

export function Modal({ title, onClose, children, actions }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
        {actions && <div className="actions">{actions}</div>}
      </div>
    </div>
  )
}

export function SendIcon() {
  return <svg width="18" height="16" viewBox="0 0 18 16"><path d="M1 8H16 M10 1.5L16.5 8L10 14.5" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

export function Chevron({ dir = 'down', size = 14 }) {
  const d = { down: 'M2 5l5 5 5-5', left: 'M9 2L4 7l5 5', right: 'M5 2l5 5-5 5' }[dir]
  return <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true"><path d={d} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

// 지연 표시 · 색만으로 구분하지 않도록 글자 배지
export function DelayBadge({ s }) {
  if (s.state === 'overdue') return <span className="badge badge-xs" style={{ color: 'var(--red)', background: soft('var(--red)', 13) }}>{s.daysLate}일 초과</span>
  if (s.state === 'waiting') return <span className="badge badge-xs" style={{ color: 'var(--text-sub)', background: soft('var(--muted)') }}>선행 대기{s.daysLate ? ` · ${s.daysLate}일 초과` : ''}</span>
  if (s.state === 'behind') return <span className="badge badge-xs" style={{ color: 'var(--orange)', background: soft('var(--orange)') }}>지연 위험</span>
  return null
}
