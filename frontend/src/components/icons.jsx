// 좌측 메뉴 아이콘 · 시안의 둥근 사각형 선 굵기(2px)에 맞춘 선 아이콘
const P = {
  dashboard: <><rect x="2" y="2" width="6" height="7" rx="2" /><rect x="10" y="2" width="6" height="4" rx="2" /><rect x="10" y="8" width="6" height="8" rx="2" /><rect x="2" y="11" width="6" height="5" rx="2" /></>,
  projects: <><path d="M2 5.5A2 2 0 0 1 4 3.5h3l2 2h5a2 2 0 0 1 2 2V14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" /></>,
  gantt: <><path d="M3 4h7M6 9h8M4 14h6" /></>,
  kanban: <><rect x="2" y="2" width="4" height="14" rx="1.5" /><rect x="7.5" y="2" width="4" height="9" rx="1.5" /><rect x="13" y="2" width="3" height="11" rx="1.5" /></>,
  docs: <><path d="M4 2h6l4 4v10H4z" /><path d="M10 2v4h4M7 10h4M7 13h4" /></>,
  my: <><rect x="3" y="2.5" width="12" height="13.5" rx="2" /><path d="M6 7.5l1.6 1.6L11 5.8M6 12.5h6" /></>,
  agent: <><path d="M9 2l1.6 5.4L16 9l-5.4 1.6L9 16l-1.6-5.4L2 9l5.4-1.6z" /></>,
  perm: <><circle cx="9" cy="6" r="3.2" /><path d="M3 16c.6-3 3-4.6 6-4.6s5.4 1.6 6 4.6" /></>,
  mcp: <><path d="M6 2v4M12 2v4M4.5 6h9v3a4.5 4.5 0 0 1-9 0zM9 13.5V16" /></>,
  llm: <><circle cx="9" cy="9" r="2.5" /><path d="M9 1.8v2M9 14.2v2M1.8 9h2M14.2 9h2M3.9 3.9l1.4 1.4M12.7 12.7l1.4 1.4M3.9 14.1l1.4-1.4M12.7 5.3l1.4-1.4" /></>,
}

export default function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}>
      {P[name]}
    </svg>
  )
}
