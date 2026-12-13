// src/composables/useBackupRestore.ts
//
// Coordinates Pinia store synchronization around backup export and restore:
// - `syncStoresBeforeExport()` flushes active config, MCP, UI, stats, and artifacts state
//   to localStorage before building an archive so env/default values are never omitted.
// - `reloadStoresAfterRestore()` rehydrates every Pinia store from the restored localStorage
//   in dependency-safe order before refreshing remote model catalogs, preventing stale
//   watchers from overwriting restored keys.
// - `summarizeConfigBackup()` extracts a quick breakdown of providers, MCP servers, skills,
//   and themes from a parsed localStorage dump for the BackupModal import preview.
import { useAuthStore } from '../stores/auth';
import { useConfigStore } from '../stores/config';
import { useMcpStore } from '../stores/mcp';
import { useUIStore } from '../stores/ui';
import { useStatsStore } from '../stores/stats';
import { useArtifactStore } from '../stores/artifacts';
import { useSessionStore } from '../stores/sessions';

export interface ConfigBackupSummary {
    providersCount: number;
    mcpServersCount: number;
    hasMcpRelay: boolean;
    skillsCount: number;
    customSkillsCount: number;
    customThemesCount: number;
    hasSystemPrompt: boolean;
    hasToolsServer: boolean;
    hasStats: boolean;
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
    if (!raw) return fallback;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
}

/** Extract a human-readable summary of what configuration items exist in a backup's localStorage dump. */
export function summarizeConfigBackup(localStorageData: Record<string, string>): ConfigBackupSummary {
    const rawProviders = safeParseJson<unknown[]>(localStorageData['gemini_custom_providers'], []);
    let providersCount = Array.isArray(rawProviders) ? rawProviders.length : 0;
    if (providersCount === 0 && localStorageData['gemini_api_key']?.trim()) {
        providersCount = 1;
    }

    const rawMcpServers = safeParseJson<unknown[]>(localStorageData['gemini_mcp_servers'], []);
    const mcpServersCount = Array.isArray(rawMcpServers) ? rawMcpServers.length : 0;
    const hasMcpRelay = Boolean(localStorageData['gemini_mcp_proxy_url']?.trim());

    const rawSkills = safeParseJson<Array<{ builtin?: boolean }>>(localStorageData['gemini_skills'], []);
    const skillsList = Array.isArray(rawSkills) ? rawSkills : [];
    const skillsCount = skillsList.length;
    const customSkillsCount = skillsList.filter(s => s && !s.builtin).length;

    const rawThemes = safeParseJson<unknown[]>(localStorageData['gemini_ui_custom_themes'], []);
    const customThemesCount = Array.isArray(rawThemes) ? rawThemes.length : 0;

    const hasSystemPrompt = Boolean(localStorageData['gemini_system_prompt']?.trim());
    const hasToolsServer = Boolean(
        localStorageData['gemini_tools_backend_url']?.trim() ||
        localStorageData['gemini_tools_api_key']?.trim()
    );

    const rawStats = safeParseJson<{ totalSaved?: { requests?: number }; dailyStats?: Record<string, unknown> } | null>(
        localStorageData['gemini_global_cost_stats'],
        null
    );
    const hasStats = Boolean(
        rawStats?.totalSaved?.requests ||
        (rawStats?.dailyStats && Object.keys(rawStats.dailyStats).length > 0)
    );

    return {
        providersCount,
        mcpServersCount,
        hasMcpRelay,
        skillsCount,
        customSkillsCount,
        customThemesCount,
        hasSystemPrompt,
        hasToolsServer,
        hasStats
    };
}

export function useBackupRestore() {
    const auth = useAuthStore();
    const config = useConfigStore();
    const mcp = useMcpStore();
    const ui = useUIStore();
    const stats = useStatsStore();
    const artifacts = useArtifactStore();
    const sessionStore = useSessionStore();

    /** Flush all active store settings into localStorage right before generating an archive. */
    function syncStoresBeforeExport(): void {
        config.syncToLocalStorage();
        mcp.syncToLocalStorage();
        ui.syncToLocalStorage();
        stats.syncToLocalStorage();
        artifacts.syncToLocalStorage();
    }

    /** Rehydrate all Pinia stores from restored storage without letting stale watchers clobber keys. */
    async function reloadStoresAfterRestore(options: {
        restoredChats: boolean;
        restoredLocalStorage: boolean;
    }): Promise<void> {
        if (options.restoredLocalStorage) {
            // 1. Reload config first (auth.apiKey / auth.baseUrl compute from config.customProviders)
            config.reloadFromLocalStorage();
            // 2. Reload auth (Google Drive session, clientId, and dismiss auth gate if configured)
            auth.reloadFromLocalStorage();
            // 3. Reload MCP servers, relay config, excluded tools (and trigger tool discovery)
            mcp.reloadFromLocalStorage();
            // 4. Reload cost statistics and pinned artifacts
            stats.reloadFromLocalStorage();
            artifacts.reloadFromLocalStorage();
            // 5. Reload all UI themes, appearance, and layout settings
            ui.reloadFromLocalStorage();
        }

        // 6. Reload IndexedDB sessions if chats were restored
        if (options.restoredChats) {
            if (options.restoredLocalStorage) {
                const restoredSessionId = localStorage.getItem('gemini_current_session_id');
                if (restoredSessionId) {
                    sessionStore.currentSessionId = restoredSessionId;
                }
            }
            await sessionStore.initDB();
        }

        // 7. Refresh remote model catalogs and managed skills AFTER customProviders has been rehydrated
        if (options.restoredLocalStorage) {
            if (config.customProviders.length > 0) {
                config.refreshAllProviders(true).catch(() => {});
            }
            config.syncManagedSkills().catch(() => {});
        }
    }

    return {
        syncStoresBeforeExport,
        reloadStoresAfterRestore,
        summarizeConfigBackup
    };
}
