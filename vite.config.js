import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
  server: {
    host: '0.0.0.0',
    port: 9000,
    strictPort: true,
    watch: {
      usePolling: true,
    },
    hmr: {
      clientPort: 9000,
    },
  },
  build: {
    chunkSizeWarningLimit: 800, // Слегка поднимаем порог предупреждения для оптимизированных библиотек
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // Разделяем Excel-функции
            if (id.includes('xlsx') || id.includes('jszip') || id.includes('excel')) {
              return 'vendor-excel';
            }
            // Выносим тяжелый синтаксический хайлайтер
            if (id.includes('highlight.js')) {
              return 'vendor-highlight';
            }
            // Выносим тяжелые формулы KaTeX
            if (id.includes('katex')) {
              return 'vendor-katex';
            }
            // Ядро фреймворка (Vue, Pinia, Router)
            if (id.includes('vue') || id.includes('pinia') || id.includes('vue-router')) {
              return 'vendor-core';
            }
            // Все прочие внешние зависимости
            return 'vendor-libs';
          }
        }
      }
    }
  }
})