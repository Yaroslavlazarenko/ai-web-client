import { createRouter, createWebHistory } from 'vue-router';
import ChatView from '../views/ChatView.vue';    // Создан на шаге 1
import CookiesView from '../views/CookiesView.vue'; // Создан ранее

const router = createRouter({
    history: createWebHistory(),
    routes: [
        {
            path: '/',
            name: 'chat',
            component: ChatView
        },
        {
            path: '/cookies',
            name: 'cookies',
            component: CookiesView
        }
    ]
});

export default router;