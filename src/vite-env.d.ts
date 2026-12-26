/// <reference types="vite/client" />

/**
 * Type declarations for environment variables (.env files).
 * Every variable prefixed with VITE_ must be declared here
 * to enable autocompletion and type checking in TypeScript.
 */
interface ImportMetaEnv {
    readonly VITE_GEMINI_API_BASE_URL: string
    readonly VITE_PROXY_API_BASE_URL: string
    readonly VITE_GOOGLE_API_KEY: string
    readonly VITE_UTILS_API_BASE_URL: string
    readonly VITE_METRICS_API_BASE_URL: string
    readonly VITE_MCP_RELAY_URL: string
    readonly VITE_MCP_RELAY_API_KEY: string
    readonly VITE_TRUSTED_HOSTS: string
    readonly VITE_YT_API_BASE_URL?: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}

/**
 * Lets TypeScript understand imports of .vue files from .ts files.
 */
declare module '*.vue' {
    import type { DefineComponent } from 'vue'
    const component: DefineComponent<{}, {}, any>
    export default component
}

/**
 * Optional: typing for CSS modules (if used)
 */
declare module '*.module.css' {
    const classes: { [key: string]: string }
    export default classes
}

declare module '*.module.scss' {
    const classes: { [key: string]: string }
    export default classes
}