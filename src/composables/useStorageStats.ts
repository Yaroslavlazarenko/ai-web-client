import { ref, onMounted, onUnmounted } from 'vue';

export function useStorageStats() {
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
        // Подсчет LocalStorage
        let lsBytes = 0;
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key) {
                const val = localStorage.getItem(key) || '';
                lsBytes += (key.length + val.length) * 2; // Строки в JS весят 2 байта на символ
            }
        }
        lsUsage.value.used = lsBytes;
        lsUsage.value.percent = Math.min((lsBytes / lsUsage.value.total) * 100, 100);

        // Подсчет IndexedDB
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
        // Обновляем статистику каждые 5 секунд
        statsInterval = setInterval(updateStorageStats, 5000);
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