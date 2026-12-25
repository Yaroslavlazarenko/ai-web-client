// useStorageStats — monitor local storage usage. localStorage is summed as
// (key.length + value.length) * 2 bytes (JS strings are UTF-16); IndexedDB usage comes
// from the Storage Estimate API. Refreshes every 5s while `isShown()`, exposes {used,total,percent} for each,
// and a formatBytes() helper. Percent is clamped to 100%.
import { ref, onMounted, onUnmounted } from 'vue';

export function useStorageStats(isShown: () => boolean = () => true) {
    const lsUsage = ref({ used: 0, total: 5 * 1024 * 1024, percent: 0 });
    const dbUsage = ref({ used: 0, total: 0, percent: 0 });
    let statsInterval: ReturnType<typeof setInterval> | null = null;

    const formatBytes = (bytes: number, decimals = 2) => {
        if (!+bytes) return '0 B';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
    };

    const updateStorageStats = async () => {
        // Measure LocalStorage usage
        let lsBytes = 0;
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key) {
                const val = localStorage.getItem(key) || '';
                lsBytes += (key.length + val.length) * 2; // JS strings take 2 bytes per character
            }
        }
        lsUsage.value.used = lsBytes;
        lsUsage.value.percent = Math.min((lsBytes / lsUsage.value.total) * 100, 100);

        // Measure IndexedDB usage
        if (navigator.storage && navigator.storage.estimate) {
            const estimate = await navigator.storage.estimate();
            dbUsage.value.used = estimate.usage || 0;
            dbUsage.value.total = estimate.quota || 0;
            if (dbUsage.value.total > 0) {
                dbUsage.value.percent = Math.min((dbUsage.value.used / dbUsage.value.total) * 100, 100);
            }
        }
    };

    onMounted(() => {
        updateStorageStats();
        // Refresh stats every 5 seconds
        statsInterval = setInterval(() => { if (isShown()) updateStorageStats(); }, 5000);
    });

    onUnmounted(() => {
        if (statsInterval) clearInterval(statsInterval);
    });

    return {
        lsUsage,
        dbUsage,
        formatBytes,
        updateStorageStats
    };
}