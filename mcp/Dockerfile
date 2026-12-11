# 실습 06 · MCP 서버
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# root 가 아닌 사용자로 실행 · BM25 모델(문서 검색 sparse 벡터)은 이 사용자로 이미지에 미리 받아 둠
RUN useradd --create-home --uid 10001 app && chown app /app
USER app
ENV FASTEMBED_CACHE_PATH=/app/.cache/fastembed
RUN python -c "from fastembed import SparseTextEmbedding; SparseTextEmbedding(model_name='Qdrant/bm25')"
COPY server.py .
# 컨테이너 밖에서 접속하려면 0.0.0.0
ENV MCP_HOST=0.0.0.0 MCP_PORT=8000
EXPOSE 8000
CMD ["python", "server.py"]
