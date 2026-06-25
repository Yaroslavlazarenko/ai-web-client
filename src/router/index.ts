import { createRouter, createWebHistory } from 'vue-router';
import ChatView from '../views/ChatView.vue';    // created in step 1
import CookiesView from '../views/CookiesView.vue';
import StatsView from "../views/StatsView.vue";
import MetricsView from "../views/MetricsView.vue"; // created earlier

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
        }
    ]
});

export default router;