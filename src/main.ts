import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { vResize } from './directives/vResize';
import App from './App.vue'
import router from './router'

// ПОДКЛЮЧАЕМ ВАШ CSS ТУТ:
import './assets/main.css'
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/atom-one-dark.css';

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

app.directive('resize', vResize);
app.mount('#app')