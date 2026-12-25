// src/utils/preload.ts
//
// Code that the first screen does not need is split into separate chunks. Once the app is
// up, fetch the ones the user is likely to need next, one at a time while the browser is
// idle, so that opening them later does not wait for the network.

/** Resolve when the main thread has nothing urgent to do (or after `timeout` ms). */
export function whenIdle(timeout = 2000): Promise<void> {
    return new Promise(resolve => {
        if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout });
        else setTimeout(resolve, 200);
    });
}

const CHUNKS: Array<() => Promise<unknown>> = [
    () => import('./markdownLoader').then(m => m.loadMarkdown()),
    () => import('../components/layout/sidebar-right/SidebarRight.vue'),
    () => import('../components/modals/MessageMediaViewer.vue'),
    () => import('../components/modals/ChatFilesModal.vue'),
    () => import('../components/modals/RenameSessionModal.vue'),
    () => import('../components/chat/BtwChatWindow.vue'),
    () => import('../components/modals/AttachLinkModal.vue'),
    () => import('../components/modals/CategoryModal.vue'),
    () => import('../components/modals/ApiKeyModal.vue'),
    () => import('../components/modals/FileEditorModal.vue'),
    () => import('../components/modals/ImageEditorModal.vue'),
    () => import('../components/modals/BackupModal.vue'),
    () => import('../components/modals/ConfigShareModal.vue'),
    () => import('../components/modals/CameraModal.vue'),
    () => import('../views/StatsView.vue')
];

let started = false;

export async function preloadChunks() {
    if (started || (navigator as any).connection?.saveData) return;
    started = true;
    for (const load of CHUNKS) {
        await whenIdle();
        await load().catch(() => {}); // the real use will report a failure
    }
}
