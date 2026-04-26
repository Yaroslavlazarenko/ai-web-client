import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';

export interface McpServerConfig {
    id: string;
    name: string;
    url: string;
    headers: Record<string, string>;
    enabled: boolean;
}

const LS_MCP_SERVERS = 'gemini_mcp_servers';
const LS_MCP_PROXY_URL = 'gemini_mcp_proxy_url';
const DEFAULT_PROXY_URL = import.meta.env.VITE_MCP_PROXY_URL || 'http://localhost:8000';

export const useMcpStore = defineStore('mcp', () => {
    const servers = ref<McpServerConfig[]>(JSON.parse(localStorage.getItem(LS_MCP_SERVERS) || '[]'));
    const proxyUrl = ref(localStorage.getItem(LS_MCP_PROXY_URL) || DEFAULT_PROXY_URL);

    watch(servers, (val) => {
        localStorage.setItem(LS_MCP_SERVERS, JSON.stringify(val));
    }, { deep: true });

    watch(proxyUrl, (val) => {
        localStorage.setItem(LS_MCP_PROXY_URL, val);
    });

    const isAnyServerEnabled = computed(() => {
        return servers.value.some(s => s.enabled);
    });

    const mcpHeaderValue = computed(() => {
        if (!isAnyServerEnabled.value) return null;
        
        const config: Record<string, any> = {};
        servers.value.filter(s => s.enabled).forEach(s => {
            const serverConfig: any = { url: s.url };
            if (s.headers && Object.keys(s.headers).length > 0) {
                serverConfig.headers = s.headers;
            }
            config[s.name] = serverConfig;
        });

        if (Object.keys(config).length === 0) return null;

        return btoa(JSON.stringify(config));
    });

    function addServer(server: Omit<McpServerConfig, 'id'>) {
        servers.value.push({
            ...server,
            id: crypto.randomUUID()
        });
    }

    function removeServer(id: string) {
        servers.value = servers.value.filter(s => s.id !== id);
    }

    function updateServer(id: string, updates: Partial<Omit<McpServerConfig, 'id'>>) {
        const index = servers.value.findIndex(s => s.id === id);
        if (index !== -1) {
            servers.value[index] = { ...servers.value[index], ...updates };
        }
    }

    function toggleServer(id: string) {
        const server = servers.value.find(s => s.id === id);
        if (server) {
            server.enabled = !server.enabled;
        }
    }

    return {
        servers,
        proxyUrl,
        defaultProxyUrl: DEFAULT_PROXY_URL,
        isAnyServerEnabled,
        mcpHeaderValue,
        addServer,
        removeServer,
        updateServer,
        toggleServer
    };
});