# 1. Собираем JS нативно на процессоре раннера (amd64) без тормозящей эмуляции QEMU
FROM --platform=$BUILDPLATFORM node:20-alpine AS build-stage

WORKDIR /app

COPY package*.json ./
# npm ci в CI работает быстрее и строже, чем npm install
RUN npm ci

# Аргументы окружения для сборщика Vite
ARG VITE_GEMINI_API_BASE_URL
ARG VITE_PROXY_API_BASE_URL
ARG VITE_UTILS_API_BASE_URL
ARG VITE_MCP_RELAY_URL
ARG VITE_MCP_RELAY_API_KEY
ARG VITE_TRUSTED_HOSTS
ARG VITE_GOOGLE_API_KEY
ARG VITE_METRICS_API_BASE_URL

COPY . .

# Only override .env entries with non-empty build args so local builds keep .env defaults
RUN for v in \
      VITE_GEMINI_API_BASE_URL \
      VITE_PROXY_API_BASE_URL \
      VITE_UTILS_API_BASE_URL \
      VITE_MCP_RELAY_URL \
      VITE_MCP_RELAY_API_KEY \
      VITE_TRUSTED_HOSTS \
      VITE_GOOGLE_API_KEY \
      VITE_METRICS_API_BASE_URL; do \
      eval "val=\${$v-}"; \
      if [ -z "$val" ]; then unset "$v"; fi; \
    done && \
    npm run build

# 2. Финальный образ Nginx (автоматически создастся и под amd64, и под arm64)
FROM nginx:stable-alpine

COPY --from=build-stage /app/dist /usr/share/nginx/html

# Кэширование, готовые .br/.gz и маршрутизация Vue Router
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 9000

CMD ["nginx", "-g", "daemon off;"]
