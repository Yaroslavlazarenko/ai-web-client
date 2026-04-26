/// <reference types="vite/client" />

/**
 * Описание типов для переменных окружения (.env файлы).
 * Все переменные, начинающиеся с VITE_, должны быть описаны здесь
 * для обеспечения автодополнения и проверки типов в TypeScript.
 */
interface ImportMetaEnv {
    readonly VITE_GEMINI_API_BASE_URL: string
    readonly VITE_PROXY_API_BASE_URL: string
    readonly VITE_GOOGLE_CLIENT_ID: string
    readonly VITE_GOOGLE_API_KEY: string // <--- Добавили
    readonly VITE_GROQ_API_KEY: string
    readonly VITE_YT_API_BASE_URL: string
    readonly VITE_METRICS_API_BASE_URL: string
    readonly VITE_MCP_PROXY_URL: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}

/**
 * Позволяет TypeScript понимать импорты .vue файлов в .ts файлах.
 */
declare module '*.vue' {
    import type { DefineComponent } from 'vue'
    const component: DefineComponent<{}, {}, any>
    export default component
}

/**
 * Опционально: Типизация для CSS модулей (если используете)
 */
declare module '*.module.css' {
    const classes: { [key: string]: string }
    export default classes
}

declare module '*.module.scss' {
    const classes: { [key: string]: string }
    export default classes
}