import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';

export interface McpServerConfig {
    id: string;
    name: string;
    url: string;
    type: string;
    headers: Record<string, string>;
    enabled: boolean;
}

const LS_MCP_SERVERS = 'gemini_mcp_servers';
const LS_MCP_PROXY_URL = 'gemini_mcp_proxy_url';
const DEFAULT_PROXY_URL = import.meta.env.VITE_MCP_PROXY_URL || 'http://localhost:8000';

export const useMcpStore = defineStore('mcp', () => {
    const servers = ref<McpServerConfig[]>(JSON.parse(localStorage.getItem(LS_MCP_SERVERS) || '[]'));
    const proxyUrl = ref(localStorage.getItem(LS_MCP_PROXY_URL) || DEFAULT_PROXY_URL);
    
    // Новые состояния для инструментов
    const availableTools = ref<any[]>([]);
    const excludedTools = ref<string[]>(JSON.parse(localStorage.getItem('gemini_mcp_excluded_tools') || '[]'));
    const isFetchingTools = ref(false);
    const toolsError = ref('');

    watch(servers, (val) => {
        localStorage.setItem(LS_MCP_SERVERS, JSON.stringify(val));
    }, { deep: true });

    watch(proxyUrl, (val) => {
        localStorage.setItem(LS_MCP_PROXY_URL, val);
    });
    
    watch(excludedTools, (val) => {
        localStorage.setItem('gemini_mcp_excluded_tools', JSON.stringify(val));
    }, { deep: true });

    const isAnyServerEnabled = computed(() => {
        return servers.value.some(s => s.enabled);
    });

    const mcpHeaderValue = computed(() => {
        if (!isAnyServerEnabled.value) return null;
        
        const config: Record<string, any> = {};
        servers.value.filter(s => s.enabled).forEach(s => {
            const serverConfig: any = { 
                url: s.url,
                type: s.type || 'http' 
            };
            if (s.headers && Object.keys(s.headers).length > 0) {
                serverConfig.headers = s.headers;
            }
            config[s.name] = serverConfig;
        });

        if (Object.keys(config).length === 0) return null;

        return btoa(JSON.stringify(config));
    });

    const mcpAllServersHeaderValue = computed(() => {
        if (servers.value.length === 0) return null;
        
        const config: Record<string, any> = {};
        servers.value.forEach(s => {
            const serverConfig: any = { 
                url: s.url,
                type: s.type || 'http'
            };
            if (s.headers && Object.keys(s.headers).length > 0) {
                serverConfig.headers = s.headers;
            }
            config[s.name] = serverConfig;
        });

        return btoa(JSON.stringify(config));
    });

    const mcpExcludedToolsHeaderValue = computed(() => {
        if (excludedTools.value.length === 0) return null;
        return btoa(JSON.stringify(excludedTools.value));
    });

    async function fetchTools() {
        if (servers.value.length === 0 || !mcpAllServersHeaderValue.value) {
            availableTools.value = [];
            return;
        }

        isFetchingTools.value = true;
        toolsError.value = '';

        try {
            // Формируем правильный URL для бэкенда (убираем trailing slash если есть)
            const baseUrl = proxyUrl.value.replace(/\/$/, '');
            const response = await fetch(`${baseUrl}/v1/mcp/tools`, {
                method: 'GET',
                headers: {
                    'X-MCP-Servers': mcpAllServersHeaderValue.value,
                    'ngrok-skip-browser-warning': 'true'
                }
            });

            if (!response.ok) {
                throw new Error(`Failed to fetch tools: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            
            // Если пришли пустые тулы, но раньше они были, возможно сервер просто отвалился,
            // но мы всё равно обновляем стейт на то что пришло с бэкенда.
            availableTools.value = data.tools || [];
            
            // Очищаем excludedTools от тех, которых больше нет
            const currentToolNames = availableTools.value.map((t: any) => t.name);
            excludedTools.value = excludedTools.value.filter(name => currentToolNames.includes(name));
        } catch (e: any) {
            console.error('Error fetching MCP tools:', e);
            toolsError.value = e.message;
            // Не затираем availableTools.value при ошибке сети, чтобы оставить "старые" (кешированные) тулы серыми
        } finally {
            isFetchingTools.value = false;
        }
    }

    function toggleToolExclusion(toolName: string, serverName: string) {
        const index = excludedTools.value.indexOf(toolName);
        if (index === -1) {
            excludedTools.value.push(toolName);
        } else {
            excludedTools.value.splice(index, 1);
        }

        // Check if all tools for this server are now excluded
        const serverTools = availableTools.value.filter(t => t.serverName === serverName);
        if (serverTools.length > 0) {
            const allExcluded = serverTools.every(t => excludedTools.value.includes(t.name));
            const serverConfig = servers.value.find(s => s.name === serverName);
            if (allExcluded && serverConfig && serverConfig.enabled) {
                // If all tools are excluded, disable the server
                serverConfig.enabled = false;
            } else if (!allExcluded && serverConfig && !serverConfig.enabled) {
                 serverConfig.enabled = true;
            }
        }
    }

    function addServer(server: Omit<McpServerConfig, 'id'>) {
        servers.value.push({
            ...server,
            id: crypto.randomUUID()
        });
        fetchTools();
    }

    function removeServer(id: string) {
        servers.value = servers.value.filter(s => s.id !== id);
        fetchTools();
    }

    function updateServer(id: string, updates: Partial<Omit<McpServerConfig, 'id'>>) {
        const index = servers.value.findIndex(s => s.id === id);
        if (index !== -1) {
            servers.value[index] = { ...servers.value[index], ...updates };
        }
        fetchTools();
    }

    function toggleServer(id: string) {
        const server = servers.value.find(s => s.id === id);
        if (server) {
            server.enabled = !server.enabled;
            
            if (server.enabled) {
                const toolsForThisServer = availableTools.value.filter(t => t.serverName === server.name);
                toolsForThisServer.forEach(t => {
                   const idx = excludedTools.value.indexOf(t.name);
                   if (idx !== -1) {
                       excludedTools.value.splice(idx, 1);
                   }
                });
            }
        }
    }

    // Первоначальная загрузка инструментов, если есть настроенные серверы
    if (servers.value.length > 0) {
        fetchTools();
    }

    return {
        servers,
        proxyUrl,
        defaultProxyUrl: DEFAULT_PROXY_URL,
        availableTools,
        excludedTools,
        isFetchingTools,
        toolsError,
        isAnyServerEnabled,
        mcpHeaderValue,
        mcpExcludedToolsHeaderValue,
        fetchTools,
        toggleToolExclusion,
        addServer,
        removeServer,
        updateServer,
        toggleServer
    };
});