# 실습 06 · MCP 서버 · 가상환경(venv) 만들고 패키지 설치 (Windows PowerShell)
# 실행:  .\setup.ps1
# 스크립트 실행이 막혀 있으면 먼저:  Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass

python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt

# env 는 backend/.env 를 같이 씀 (MCP_TOKEN · QDRANT_URL 등)
Write-Host "설치 완료. 실행:  .\.venv\Scripts\Activate.ps1 ; python server.py"
