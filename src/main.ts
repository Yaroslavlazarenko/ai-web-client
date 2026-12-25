import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { vResize } from './directives/vResize';
import App from './App.vue'
import router from './router'
import { getDB } from './utils/db';
import { useUIStore } from './stores/ui';

// Opening the database takes a while; start before the app is built
getDB().catch(() => {});

// Kill any old Service Workers (so the PWA doesn't cache stale code with batch requests)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(function(registrations) {
    for(let registration of registrations) {
      registration.unregister();
      console.log('Unregistered zombie service worker:', registration);
    }
  });
}

// Global CSS imports
import './assets/main.css'
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/atom-one-dark.css';

// Polyfill window.btoa and window.atob to be Unicode / UTF-8 safe across the entire application and all dependencies
if (typeof window !== 'undefined' && window.btoa) {
  const originalBtoa = window.btoa;
  window.btoa = function(str: string): string {
    try {
      return originalBtoa(str);
    } catch {
      return originalBtoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (_, p1) => {
        return String.fromCharCode(parseInt(p1, 16));
      }));
    }
  };
}

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

app.directive('resize', vResize);

// A chunk that cannot be loaded usually means a new version was deployed while this tab was
// open. Say so instead of silently doing nothing.
window.addEventListener('vite:preloadError', () => {
  if (navigator.onLine) useUIStore(pinia).showError('Gem AI was updated. Please reload the page to continue.');
});

app.mount('#app')
