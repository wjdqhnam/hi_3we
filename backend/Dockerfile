# 실습 06 · backend (node:sqlite 의 backup() 을 쓰려면 Node 22.16+ · 개발 환경과 같은 26)
FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY scripts ./scripts
# 볼륨은 처음 만들 때 이 폴더의 소유자를 물려받음 → node 사용자로 DB 쓰기 가능
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENV PORT=4000 DB_PATH=/app/data/pm.db
VOLUME /app/data
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
