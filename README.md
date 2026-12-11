# PM Schedule · AI와 함께 쓰는 프로젝트 일정 관리

개발 프로젝트의 **일정 · 업무 · 문서**를 한 화면에서 관리하고, **AI 챗봇**과 **MCP로 연결한 외부 AI**(Claude Desktop · Claude Code 등)가 같은 데이터를 함께 다루는 웹 서비스입니다.
일정이 계획보다 느려지면 마감이 지나기 전에 **먼저 알려 주는 자동 알림**이 들어 있습니다.

## 주요 기능

| 기능 | 설명 |
|---|---|
| 대시보드 | Task 현황 · 오늘의 변화(어제 대비) · 팀원별 업무량 · 프로젝트별 진행률 |
| WBS 일정표 | Task 날짜 막대 · 선행 관계 화살표 · 주경로 · 오늘 / 목표일 선 · 막대를 끌어 일정 조정(연쇄 미리보기) |
| 업무 보드 | 대기 → 진행 → 검토 → 완료 · 끌어서 상태 변경 · 보류 영역 · AI가 등록한 Task는 `NEW · Agent` 표시 |
| 문서 | 프로젝트별 기획 / 설계 폴더 · 마크다운 작성 · 미리보기 · 검색 |
| AI 챗봇 | 모든 화면 오른쪽 · 말로 조회 · Task 등록 / 수정은 **제안 카드 → 사람 승인** 후 실행 |
| MCP 서버 | 외부 AI가 쓰는 도구 26개 (Task · 일정 · 문서 · 프로젝트 · 변경 이력 · 버그 연동) |
| 자동 알림 | 매시간 일정 상태 기록 → 어제와 비교 → 나빠진 날 Slack(웹훅)으로 하루 한 번 알림 |
| 변경 이력 | 누가 · 언제 · 무엇을 · 왜 바꿨는지 Task / 프로젝트 단위로 기록 |
| 권한 | 관리자 · 매니저 · 멤버 · 뷰어 4단계 · 프로젝트별 접근 권한 |

## 구성

```
  브라우저 ──http──▶ frontend (React · nginx)          Claude Desktop · Claude Code
                           │ /api                              │ MCP
                           ▼                                   ▼
                     backend (Node · Express) ◀──/api── mcp (Python · MCP SDK)
                      │   ├─ routes      입구 · 권한 검사
                      │   ├─ services    프로젝트 · Task · 문서 · 이력 · 지연 판정 · 예상 종료일
                      │   ├─ domain      날짜 · 일정 예측 규칙
                      │   ├─ agent       앱 내 AI 챗봇 (Claude API · 제안 → 승인)
                      │   └─ ⏱ 매시간    일정 기록 → 어제 대비 변화 → Slack 알림
                      ▼
                   SQLite
```

- 화면 · 앱 챗봇 · 외부 AI 세 입구가 모두 **같은 백엔드**를 거치므로 권한과 계산 결과가 어디서나 같습니다.
- 앱 챗봇은 백엔드가 Claude API를 직접 호출하고, 외부 AI는 MCP 서버를 통해 백엔드 API를 부릅니다.

## 일정 판정 규칙

| 상태 | 기준 |
|---|---|
| 마감 초과 | 마감일이 지났는데 완료 전 |
| 진행 지연 | 기간의 25% 이상 지났고 계획 대비 진행률(SPI)이 0.8 미만 |
| 진행 정체 | 진행 중인데 3일째 진행률이 그대로 |

예상 종료일은 선행 관계를 따라 주경로로 계산하고, 저장한 기준선과 비교해 며칠 밀렸는지 보여 줍니다.

## 바이브코딩 × MCP

Claude Code / Claude Desktop에 MCP 서버를 연결하면 코딩하던 대화창에서 바로 일정을 다룰 수 있습니다.

```
> 예약 API 다 만들었어. 일정 반영해 줘
  Claude → update_task  예약 API 개발 · 완료 100%
> 메일 알림은 SMTP 계정 나오면 시작할게
  Claude → note_blocker  메일 알림 연동 · SMTP 계정 대기
```

입력은 대화로 쉽게 하고, 판단과 경고는 백엔드가 매시간 자동으로 합니다.

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| frontend | React 18 · Vite · React Router · react-markdown |
| backend | Node.js 26 · Express 5 · SQLite (`node:sqlite`) · bcrypt · JWT · Anthropic SDK |
| mcp | Python 3.13 · MCP SDK · httpx · Qdrant(선택, 문서 의미 검색) |
| 배포 | Docker Compose · nginx (비root 실행 · 보안 헤더) |

## 폴더

```
backend/   API 서버 · 테스트 (test/)
frontend/  화면 · 목 데이터 모드 포함
mcp/       MCP 서버 · 설치 스크립트
docker-compose.yml
```

## 실행

### Docker

```bash
cp .env.example .env      # JWT_SECRET · APP_SECRET · MCP_TOKEN 에 긴 임의 문자열 입력
docker compose up -d --build
```

| 주소 | 내용 |
|---|---|
| http://localhost:8080 | 화면 |
| http://127.0.0.1:4000/api/health | backend 상태 확인 |
| http://127.0.0.1:8000/mcp | MCP 서버 (외부 AI 연결 주소) |

### 개발 모드 (Docker 없이)

| 순서 | 폴더 | 명령 |
|---|---|---|
| 1 | backend | `npm install` → `npm run dev` |
| 2 | mcp | `./setup.sh` (Windows: `.\setup.ps1`) → `.venv` 의 python 으로 `server.py` 실행 |
| 3 | frontend | `npm install` → `npm run dev:api` (백엔드 없이 목 데이터: `npm run dev`) |

- 개발 모드에서는 처음 실행할 때 예시 계정과 데이터가 들어갑니다 (`backend/src/core/seedData.js`).
- 데이터를 처음 상태로: `npm run reset` · 백업: `npm run backup`

### 주요 환경 변수 (`.env`)

| 이름 | 용도 |
|---|---|
| `JWT_SECRET` · `APP_SECRET` | 로그인 토큰 서명 · API 키 암호화 |
| `MCP_TOKEN` | MCP 서버가 백엔드를 부를 때 쓰는 서비스 계정 토큰 |
| `ANTHROPIC_API_KEY` | 앱 내 AI 챗봇 (화면의 LLM 설정에서도 입력 가능) |
| `ALERT_WEBHOOK_URL` | 일정 알림을 받을 Slack 호환 웹훅 주소 |
| `QDRANT_URL` · `QDRANT_API_KEY` · `OPENROUTER_KEY` | 문서 의미 검색 (선택) |

## 테스트

```bash
cd backend
npm test          # 단위 테스트 (일정 계산 · 알림 · 버그 연동 · 이력 · 비밀번호 · 에이전트 도구)
npm run smoke     # 실행 중인 서버에 API 차례로 호출 (데이터가 바뀌므로 끝나면 npm run reset)
```
