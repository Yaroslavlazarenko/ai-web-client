import { createRouter, createWebHistory } from 'vue-router';
import ChatView from '../views/ChatView.vue';

const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: [
        {
            path: '/',
            name: 'chat',
            component: ChatView
        },
        {
            path: '/c/:token',
            name: 'cloud-share',
            component: ChatView
        },
        {
            path: '/invite',
            name: 'invite',
            component: ChatView
        },
        {
            path: '/join',
            name: 'join',
            component: ChatView
        },
        { path: '/stats', name: 'stats', component: () => import('../views/StatsView.vue') },
        {
            path: '/:pathMatch(.*)*',
            redirect: '/'
        }
    ]
});

export default router;