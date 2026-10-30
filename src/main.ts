import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { vResize } from './directives/vResize';
import App from './App.vue'
import router from './router'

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
app.mount('#app')