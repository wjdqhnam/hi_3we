// 초기 데이터 · frontend/src/api/mockData.js 와 같은 내용 (처음 실행 시 DB에 넣음)
// 비밀번호는 넣을 때 bcrypt 해시로 바꿔 저장

export const seed = {
  users: [
    // 비밀번호는 실제 서비스에서 서버가 해시(bcrypt 등)로 저장. 목에서는 비교용 평문만 둔다
    { id: 'u1', loginId: 'admin', password: 'admin1234', name: '김관리', email: 'admin@example.com', role: 'admin', projects: ['p1', 'p2', 'p3'] },
    { id: 'u2', loginId: 'manager', password: 'manager1234', name: '이매니저', email: 'manager@example.com', role: 'manager', projects: ['p1', 'p2'] },
    { id: 'u3', loginId: 'dev1', password: 'dev1234', name: '박개발', email: 'dev1@example.com', role: 'member', projects: ['p1', 'p3'] },
    { id: 'u4', loginId: 'dev2', password: 'dev1234', name: '최개발', email: 'dev2@example.com', role: 'member', projects: ['p2'] },
    { id: 'u5', loginId: 'viewer', password: 'viewer1234', name: '정뷰어', email: 'viewer@example.com', role: 'viewer', projects: ['p1'] },
  ],

  projects: [
    { id: 'p1', name: '프로젝트 A', color: '#2F6FEB', status: '진행', description: '사내 업무 포털 리뉴얼 · 로그인 · 대시보드 · 에이전트 연동', members: ['u1', 'u2', 'u3'], startDate: '2026-12-01', targetDate: '2026-12-20' },
    { id: 'p2', name: '프로젝트 B', color: '#F59F00', status: '진행', description: '고객 문의 자동 분류 · 답변 초안 생성', members: ['u1', 'u2', 'u4'], startDate: '2026-11-24', targetDate: '2026-12-12' },
    { id: 'p3', name: '프로젝트 C', color: '#12B886', status: '검토', description: '재고 관리 시스템 · 발주 알림', members: ['u1', 'u3'], startDate: '2026-11-17' },
    { id: 'p4', name: '프로젝트 D', color: '#7C5CFF', status: '대기', description: '사내 문서 검색 · RAG 기반 질의응답', members: ['u1'], startDate: '2026-12-08' },
  ],

  // status: todo(대기) · doing(진행) · review(검토) · done(완료)
  // start · duration = 프로젝트 시작일 기준 일 수 (간트차트)
  tasks: [
    { id: 't1', projectId: 'p1', title: '요구사항 정리', description: '인터뷰 내용 정리 · 기능 목록', status: 'done', assignee: 'u2', start: 0, duration: 3, progress: 1, createdBy: 'user', doneDaysAgo: 8 },
    { id: 't2', projectId: 'p1', title: '화면 설계', description: '10개 화면 시안 · 컴포넌트', status: 'done', assignee: 'u2', start: 2, duration: 4, progress: 1, createdBy: 'user', doneDaysAgo: 4 },
    { id: 't3', projectId: 'p1', title: 'DB 설계', description: 'SQLite 테이블 · 관계', status: 'review', assignee: 'u3', start: 4, duration: 3, progress: 0.7, createdBy: 'user', dependsOn: ['t1'] },
    { id: 't4', projectId: 'p1', title: '백엔드 API', description: 'Node.js · 인증 · Task CRUD', status: 'doing', assignee: 'u3', start: 6, duration: 5, progress: 0.3, createdBy: 'user', progressDaysAgo: 1, dependsOn: ['t3'] },
    { id: 't5', projectId: 'p1', title: 'MCP 서버', description: 'API를 MCP tool로 wrapping', status: 'doing', assignee: 'u1', start: 8, duration: 4, progress: 0.1, createdBy: 'user', progressDaysAgo: 4, dependsOn: ['t3'] },
    { id: 't6', projectId: 'p1', title: '프론트엔드', description: 'React · 10개 화면', status: 'doing', assignee: 'u3', start: 7, duration: 6, progress: 0.2, createdBy: 'user', baselineDuration: 5, progressDaysAgo: 5, dependsOn: ['t2'] },
    { id: 't7', projectId: 'p1', title: '테스트', description: '시나리오 테스트 · 배포 점검', status: 'todo', assignee: 'u2', start: 12, duration: 2, progress: 0, createdBy: 'user', dependsOn: ['t4', 't5'] },
    { id: 't8', projectId: 'p1', title: 'Docker 구성', description: 'docker compose · 설치 안내', status: 'todo', assignee: 'u1', start: 11, duration: 2, progress: 0, createdBy: 'user', dependsOn: ['t4'] },

    { id: 't20', projectId: 'p2', title: '문의 데이터 수집', description: '최근 6개월 문의 내보내기', status: 'done', assignee: 'u4', start: 0, duration: 3, progress: 1, createdBy: 'user', doneDaysAgo: 14 },
    { id: 't21', projectId: 'p2', title: '분류 기준 정의', description: '카테고리 12종', status: 'done', assignee: 'u2', start: 2, duration: 3, progress: 1, createdBy: 'user', doneDaysAgo: 12 },
    { id: 't22', projectId: 'p2', title: '분류 프롬프트', description: 'LLM 분류 정확도 측정', status: 'doing', assignee: 'u4', start: 5, duration: 4, progress: 0.5, createdBy: 'user', blocker: '정확도 측정용 라벨 데이터 200건을 CS팀에서 아직 못 받음', progressDaysAgo: 6, dependsOn: ['t21'] },
    { id: 't23', projectId: 'p2', title: '답변 초안 생성', description: '', status: 'todo', assignee: 'u4', start: 9, duration: 4, progress: 0, createdBy: 'user', dependsOn: ['t22'] },
    { id: 't24', projectId: 'p2', title: '상담원 화면', description: '', status: 'todo', assignee: 'u2', start: 10, duration: 4, progress: 0, createdBy: 'user', dependsOn: ['t22'] },

    { id: 't30', projectId: 'p3', title: '재고 테이블 설계', description: '', status: 'done', assignee: 'u3', start: 0, duration: 3, progress: 1, createdBy: 'user', doneDaysAgo: 21 },
    { id: 't31', projectId: 'p3', title: '발주 알림', description: '', status: 'done', assignee: 'u3', start: 3, duration: 4, progress: 1, createdBy: 'user', doneDaysAgo: 17, dependsOn: ['t30'] },
    { id: 't32', projectId: 'p3', title: '관리 화면', description: '', status: 'review', assignee: 'u1', start: 6, duration: 5, progress: 0.9, createdBy: 'user' },

    { id: 't40', projectId: 'p4', title: '문서 수집 범위', description: '', status: 'todo', assignee: 'u1', start: 0, duration: 3, progress: 0, createdBy: 'user' },
  ],

  docs: {
    p1: [
      {
        folder: '기획',
        files: [
          {
            name: '요구사항.md',
            content: `# 요구사항

개발 프로젝트를 한 곳에서 관리하고, 에이전트가 Task를 등록 · 조회하도록 한다.

## 사용자

- 관리자 · 매니저 · 멤버 · 뷰어
- 프로젝트별로 접근 권한을 따로 준다

## 주요 기능

1. 로그인 (비밀번호는 암호화해서 저장)
2. 대시보드 · 전체 진행사항
3. 프로젝트 · WBS 일정표 · 업무 보드
4. 기획 / 설계 문서 (md)
5. 에이전트 · MCP 연결 · LLM 설정

> 에이전트가 만든 Task는 사람이 **승인**해야 등록된다.
`,
          },
          {
            name: '화면정의.md',
            content: `# 화면 정의

| 번호 | 화면 | 설명 |
|---|---|---|
| 1 | 로그인 | 아이디 · 비밀번호 |
| 2 | 대시보드 | 요약 타일 · 프로젝트별 진행률 · 최근 Task |
| 3 | 프로젝트 관리 | 프로젝트 카드 · 새 프로젝트 |
| 4 | WBS 일정표 | 작업별 기간 · 진행률 · 오늘 표시선 |
| 5 | 업무 보드 | 대기 · 진행 · 검토 · 완료 |
| 6 | 문서 | md 문서 트리 · 뷰어 |
| 7 | 권한 관리 | 역할 · 프로젝트 접근 |
| 8 | 에이전트 | 채팅 · Task 승인 / 취소 |
| 9 | MCP 연결 | 서버 주소 · 제공 Tool |
| 10 | LLM 설정 | Provider · 모델 · API Key |

## 공통 레이아웃

- 상단 헤더 + 좌측 메뉴
- 좌측 메뉴 맨 위에 프로젝트 선택
- 우측에 에이전트 패널 (관리 화면은 접힌 상태)
`,
          },
        ],
      },
      {
        folder: '설계',
        files: [
          {
            name: '아키텍처.md',
            content: `# 아키텍처

## 구성

- **frontend** · React
- **backend** · Node.js · API 제공
- **mcp** · API를 MCP tool로 wrapping
- **agent** · 서비스 안 에이전트
- **db** · SQLite (또는 PostgreSQL)

\`\`\`
frontend ──► backend ──► db
               ▲
   mcp ────────┘  ◄── Claude · GPT · 서비스 내 agent
\`\`\`

## 설치

- Docker Desktop · \`docker compose up -d\`
`,
          },
          {
            name: 'API.md',
            content: `# API 설계

백엔드는 REST API를 제공하고, MCP 서버는 이 API를 tool로 감싼다.

## 주요 기능

- 인증 · 로그인 / 토큰 발급
- 프로젝트 · Task CRUD
- 문서 조회 · 검색

\`\`\`http
POST /api/tasks
{ "title": "...", "status": "todo" }
\`\`\`

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | /api/auth/login | 로그인 |
| GET | /api/projects | 프로젝트 목록 |
| GET | /api/projects/:id/tasks | Task 목록 |
| POST | /api/tasks | Task 등록 |
| PATCH | /api/tasks/:id | Task 상태 변경 |
| GET | /api/projects/:id/docs | 문서 트리 |
`,
          },
          {
            name: 'DB.md',
            content: `# DB 설계

## 테이블

| 테이블 | 주요 컬럼 |
|---|---|
| users | id, login_id, password_hash, name, role |
| projects | id, name, color, status |
| project_members | project_id, user_id |
| tasks | id, project_id, title, status, start, duration, progress, created_by |
| docs | id, project_id, folder, name, content |
| llm_settings | provider, model, base_url, api_key, temperature |

- \`password_hash\` · bcrypt 해시만 저장
- \`api_key\` · 암호화해서 저장
`,
          },
        ],
      },
    ],
  },

  mcp: {
    url: 'http://localhost:8000/mcp',
    running: true,
    tools: [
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
      { name: 'update_task', description: 'Task 상태 변경' },
    ],
  },

  // 시연용 어제 일정 기록 (실제 운영에서는 백엔드가 매시간 기록) · 오늘 상태와 비교해 '어제 대비' 변화가 보이게
  snapshots: [
    { projectId: 'p1', data: { projectedEnd: '2026-12-27', daysToTarget: -7, baselineSlipDays: 13, delayed: [
      { id: 't3', title: 'DB 설계', state: 'overdue', daysLate: 2, stale: false },
      { id: 't5', title: 'MCP 서버', state: 'behind', daysLate: 0, stale: false },
      { id: 't6', title: '프론트엔드', state: 'behind', daysLate: 0, stale: true },
    ] } },
    { projectId: 'p2', data: { projectedEnd: '2026-12-25', daysToTarget: -13, baselineSlipDays: 17, delayed: [
      { id: 't21', title: '분류 기준 정의', state: 'overdue', daysLate: 10, stale: false },
      { id: 't22', title: '분류 프롬프트', state: 'overdue', daysLate: 7, stale: true },
      { id: 't23', title: '답변 초안 생성', state: 'overdue', daysLate: 3, stale: false },
    ] } },
  ],

  llm: {
    provider: 'anthropic',
    model: 'claude-haiku-5-5',
    baseUrl: 'https://api.anthropic.com',
    apiKey: '',
    temperature: 0.3,
    useInAgent: true,
    allowTools: true,
    saveHistory: false,
  },
}
