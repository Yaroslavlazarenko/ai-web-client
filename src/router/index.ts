import { createRouter, createWebHistory } from 'vue-router';
import ChatView from '../views/ChatView.vue';
import StatsView from "../views/StatsView.vue";

const router = createRouter({
    history: createWebHistory(),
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
        { path: '/stats', name: 'stats', component: StatsView },
        {
            path: '/:pathMatch(.*)*',
            redirect: '/'
        }
    ]
});

export default router;