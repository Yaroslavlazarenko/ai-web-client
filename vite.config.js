import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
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
  // Workers load their libraries on demand too (all are started as modules)
  worker: {
    format: 'es',
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        // Only the framework gets a chunk of its own (it changes rarely, so it stays cached
        // across releases). Everything else follows the dynamic imports: grouping libraries
        // here would pull them back into the initial download.
        manualChunks(id) {
          if (/node_modules\/(@vue|vue|pinia|vue-router)\//.test(id)) return 'vendor-core';
        }
      }
    }
  }
})
