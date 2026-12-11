#!/usr/bin/env bash
# 실습 06 · MCP 서버 · 가상환경(venv) 만들고 패키지 설치 (macOS · Linux)
# 실행:  bash setup.sh
set -e
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt

# env 는 backend/.env 를 같이 씀 (MCP_TOKEN · QDRANT_URL 등)
echo "설치 완료. 실행:  source .venv/bin/activate && python server.py"
