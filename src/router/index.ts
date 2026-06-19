import { createRouter, createWebHistory } from 'vue-router';
import ChatView from '../views/ChatView.vue';    // Создан на шаге 1
import CookiesView from '../views/CookiesView.vue';
import StatsView from "../views/StatsView.vue";
import MetricsView from "../views/MetricsView.vue"; // Создан ранее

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
        },
        { path: '/stats', name: 'stats', component: StatsView },
        {
            path: '/metrics',
            name: 'metrics',
            component: MetricsView
        },
        {
            path: '/document-editor',
            name: 'document-editor',
            component: () => import('../views/DocumentEditorView.vue')
        }
    ]
});

export default router;