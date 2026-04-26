FROM node:20-alpine AS build-stage

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

# Объявляем аргументы сборки
ARG VITE_GEMINI_API_BASE_URL
ARG VITE_PROXY_API_BASE_URL
ARG VITE_GOOGLE_CLIENT_ID
ARG VITE_GOOGLE_API_KEY
ARG VITE_GROQ_API_KEY
ARG VITE_YT_API_BASE_URL
ARG VITE_METRICS_API_BASE_URL
ARG VITE_GROK_API_URL
ARG VITE_MCP_PROXY_URL

ENV VITE_GOOGLE_API_KEY=$VITE_GOOGLE_API_KEY
# Прокидываем их в окружение, чтобы Vite смог их подхватить
ENV VITE_GEMINI_API_BASE_URL=$VITE_GEMINI_API_BASE_URL
ENV VITE_PROXY_API_BASE_URL=$VITE_PROXY_API_BASE_URL
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
ENV VITE_GROQ_API_KEY=$VITE_GROQ_API_KEY
ENV VITE_YT_API_BASE_URL=$VITE_YT_API_BASE_URL
ENV VITE_METRICS_API_BASE_URL=$VITE_METRICS_API_BASE_URL
ENV VITE_GROK_API_URL=$VITE_GROK_API_URL
ENV VITE_MCP_PROXY_URL=$VITE_MCP_PROXY_URL

RUN npm run build

FROM nginx:stable-alpine

COPY --from=build-stage /app/dist /usr/share/nginx/html

# Настройка Nginx для правильной работы Vue Router (try_files)
RUN echo 'server { \
        listen 9000; \
        root /usr/share/nginx/html; \
        index index.html; \
        \
        # 1. Кэшируем собранную Vite статику с хэшами на 1 год \
        location /assets/ { \
            add_header Cache-Control "public, max-age=31536000, immutable"; \
        } \
        \
        # 2. Строго запрещаем кэшировать index.html \
        location = /index.html { \
            add_header Cache-Control "no-store, no-cache, must-revalidate, proxy-revalidate"; \
            add_header Pragma "no-cache"; \
            add_header Expires "0"; \
        } \
        \
        # 3. Маршрутизация SPA и файлы из папки public (favicon.ico и т.д.) \
        location / { \
            try_files $uri $uri/ /index.html; \
            # Небольшой кэш для файлов без хэшей (например, на 1 день) \
            add_header Cache-Control "public, max-age=86400"; \
        } \
   }' > /etc/nginx/conf.d/default.conf

EXPOSE 9000

CMD ["nginx", "-g", "daemon off;"]