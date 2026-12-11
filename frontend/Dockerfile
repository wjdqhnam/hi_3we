# 실습 06 · frontend · 빌드(Vite) → nginx 로 정적 파일 제공 + /api 를 backend 로 전달
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# 같은 주소(/api)로 부르고 nginx 가 backend 로 넘김 → CORS 설정 불필요
ENV VITE_USE_MOCK=false VITE_API_BASE_URL=/api
RUN npx vite build

# root 가 아닌 nginx 사용자로 실행 (80 대신 8080 에서 대기)
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -qO /dev/null http://127.0.0.1:8080/ || exit 1
