import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'

// ПОДКЛЮЧАЕМ ВАШ CSS ТУТ:
import './assets/main.css'
import 'katex/dist/katex.min.css';

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

app.mount('#app')