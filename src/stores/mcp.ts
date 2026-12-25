// src/stores/mcp.ts
//
// MCP (Model Context Protocol) store. Holds the user's MCP server list, discovers the
// tools each server exposes, and tracks which tools are excluded. Server config and the
// excluded-tool list are exposed as Base64(JSON) `computed` values that the chat
// generator forwards as `x-mcp-*` request headers. The backend automatically routes
// requests to the MCP proxy when these headers are present — no separate proxy URL is
// needed on the frontend.
import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useAuthStore } from './auth';

/** One configured MCP server. `type` defaults to 'http'; `headers` are optional
 *  per-server auth/config headers forwarded to the backend. `icon` is a local
 *  data URL or image URL for UI display (never forwarded in `x-mcp-*` headers). */
export interface McpServerConfig {
    id: string;
    name: string;
    url: string;
    type: string;
    apiKey?: string;
    headers: Record<string, string>;
    enabled: boolean;
    icon?: string;
}

const LS_MCP_SERVERS = 'gemini_mcp_servers';
const LS_MCP_PROXY_URL = 'gemini_mcp_proxy_url';
const LS_MCP_API_KEY = 'gemini_mcp_api_key';
const LS_MCP_TOOL_SERVERS = 'gemini_mcp_tool_servers';

import { safeBtoa } from '../utils/textUtils';

export const useMcpStore = defineStore('mcp', () => {
    const rawSavedServers = localStorage.getItem(LS_MCP_SERVERS);
    const initialServers: McpServerConfig[] = rawSavedServers ? JSON.parse(rawSavedServers) : [];
    const servers = ref<McpServerConfig[]>(initialServers);
    const customProxyUrl = ref<string>(
        localStorage.getItem(LS_MCP_PROXY_URL) !== null
            ? localStorage.getItem(LS_MCP_PROXY_URL)!
            : (import.meta.env.VITE_MCP_RELAY_URL || 'https://mcp-relay.example.com')
    );
    
    const defaultRelayUrl = import.meta.env.VITE_MCP_RELAY_URL || 'https://mcp-relay.example.com';
    const defaultApiKey = import.meta.env.VITE_MCP_RELAY_API_KEY || '';
    
    // If the relay URL matches the default official relay, always ensure defaultApiKey is populated!
    const savedApiKey = localStorage.getItem(LS_MCP_API_KEY);
    const initialApiKey = customProxyUrl.value === defaultRelayUrl
        ? (savedApiKey && savedApiKey.trim() ? savedApiKey : defaultApiKey)
        : (savedApiKey || '');

    const customApiKey = ref<string>(initialApiKey);
    const relayUrl = customProxyUrl;
    const relayApiKey = customApiKey;

    function setRelayConfig(url: string, key: string) {
        customProxyUrl.value = url.trim();
        const effectiveKey = (customProxyUrl.value === defaultRelayUrl && !key.trim())
            ? defaultApiKey
            : key.trim();
        customApiKey.value = effectiveKey;
        localStorage.setItem(LS_MCP_PROXY_URL, customProxyUrl.value);
        localStorage.setItem(LS_MCP_API_KEY, customApiKey.value);
    }

    // State related to discovered tools
    const availableTools = ref<any[]>([]);
    const excludedTools = ref<string[]>(JSON.parse(localStorage.getItem('gemini_mcp_excluded_tools') || '[]'));
    const toolServerMap = ref<Record<string, string>>({});
    try {
        const parsedMap = JSON.parse(localStorage.getItem(LS_MCP_TOOL_SERVERS) || '{}');
        if (parsedMap && typeof parsedMap === 'object') toolServerMap.value = parsedMap;
    } catch {}
    const isFetchingTools = ref(false);
    const toolsError = ref('');

    watch(servers, (val) => {
        localStorage.setItem(LS_MCP_SERVERS, JSON.stringify(val));
    }, { deep: true });

    watch(customProxyUrl, (val) => {
        localStorage.setItem(LS_MCP_PROXY_URL, val);
    });

    watch(customApiKey, (val) => {
        localStorage.setItem(LS_MCP_API_KEY, val);
    });

    watch(excludedTools, (val) => {
        localStorage.setItem('gemini_mcp_excluded_tools', JSON.stringify(val));
    }, { deep: true });

    const isAnyServerEnabled = computed(() => {
        return servers.value.some(s => s.enabled);
    });

    /** Base64(JSON) of the **enabled** servers — sent on generation requests so the
     *  proxy injects only the active servers' tools. `null` when none are enabled. */
    const mcpHeaderValue = computed(() => {
        if (!isAnyServerEnabled.value) return null;
        
        const config: Record<string, any> = {};
        servers.value.filter(s => s.enabled).forEach(s => {
            const serverConfig: any = { 
                url: s.url,
                type: s.type || 'http' 
            };
            const effectiveProvider = customProxyUrl.value || undefined;
            if (effectiveProvider) {
                serverConfig.provider = effectiveProvider;
            }
            const effectiveApiKey = s.apiKey || customApiKey.value || undefined;
            if (effectiveApiKey) {
                serverConfig.apiKey = effectiveApiKey;
            }
            if (s.headers && Object.keys(s.headers).length > 0) {
                serverConfig.headers = { ...s.headers };
            }
            if (effectiveApiKey) {
                if (!serverConfig.headers) serverConfig.headers = {};
                if (!serverConfig.headers['X-API-Key'] && !serverConfig.headers['x-api-key']) {
                    serverConfig.headers['X-API-Key'] = effectiveApiKey;
                }
            }
            config[s.name] = serverConfig;
        });

        if (Object.keys(config).length === 0) return null;

        return safeBtoa(JSON.stringify(config));
    });

    /** Base64(JSON) of **all** servers (enabled or not) — sent during tool discovery
     *  so the user can see and toggle every server's tools. */
    const mcpAllServersHeaderValue = computed(() => {
        if (servers.value.length === 0) return null;
        
        const config: Record<string, any> = {};
        servers.value.forEach(s => {
            const serverConfig: any = { 
                url: s.url,
                type: s.type || 'http'
            };
            const effectiveProvider = customProxyUrl.value || undefined;
            if (effectiveProvider) {
                serverConfig.provider = effectiveProvider;
            }
            const effectiveApiKey = s.apiKey || customApiKey.value || undefined;
            if (effectiveApiKey) {
                serverConfig.apiKey = effectiveApiKey;
            }
            if (s.headers && Object.keys(s.headers).length > 0) {
                serverConfig.headers = { ...s.headers };
            }
            if (effectiveApiKey) {
                if (!serverConfig.headers) serverConfig.headers = {};
                if (!serverConfig.headers['X-API-Key'] && !serverConfig.headers['x-api-key']) {
                    serverConfig.headers['X-API-Key'] = effectiveApiKey;
                }
            }
            config[s.name] = serverConfig;
        });

        return safeBtoa(JSON.stringify(config));
    });

    const mcpExcludedToolsHeaderValue = computed(() => {
        if (excludedTools.value.length === 0) return null;
        return safeBtoa(JSON.stringify(excludedTools.value));
    });

    /** Fetch the available tools (`GET /v1/mcp/tools` with the `X-MCP-Servers` header)
     *  from the configured base URL and prune stale excluded-tool entries. The backend
     *  routes MCP requests automatically when `x-mcp-servers` is present. On network
     *  error it keeps the previously-cached tool list rather than clearing it. */
    async function fetchTools() {
        if (servers.value.length === 0 || !mcpAllServersHeaderValue.value) {
            availableTools.value = [];
            return;
        }

        isFetchingTools.value = true;
        toolsError.value = '';

        try {
            const auth = useAuthStore();
            const rawBaseUrl = (customProxyUrl.value || auth.baseUrl || '').trim();
            const baseUrl = rawBaseUrl.replace(/\/(v1beta|v1)$/, '').replace(/\/+$/, '');
            if (!baseUrl) {
                return;
            }
            const requestHeaders: Record<string, string> = {
                'X-MCP-Servers': mcpAllServersHeaderValue.value
            };
            const mcpKey = (customApiKey.value || '').trim();
            if (mcpKey) {
                requestHeaders['x-mcp-api-key'] = mcpKey;
                requestHeaders['X-MCP-API-Key'] = mcpKey;
                requestHeaders['X-API-Key'] = mcpKey;
                requestHeaders['Authorization'] = `Bearer ${mcpKey}`;
            } else if (auth.apiKey) {
                requestHeaders['X-API-Key'] = auth.apiKey;
                requestHeaders['Authorization'] = `Bearer ${auth.apiKey}`;
            }
            const response = await fetch(`${baseUrl}/v1/mcp/tools`, {
                method: 'GET',
                headers: requestHeaders
            });

            if (!response.ok) {
                throw new Error(`Failed to fetch tools: ${response.status} ${response.statusText}`);
            }

            const data = await response.json();
            
            // If an empty tool list comes back when there used to be tools, the server
            // may simply have gone down — but we still update state with whatever the backend returned.
            availableTools.value = data.tools || [];

            const nextMap: Record<string, string> = {};
            for (const t of availableTools.value) {
                if (t?.name && t?.serverName) nextMap[t.name] = t.serverName;
            }
            toolServerMap.value = nextMap;
            localStorage.setItem(LS_MCP_TOOL_SERVERS, JSON.stringify(nextMap));
            
            // Prune excludedTools entries for tools that no longer exist
            const currentToolNames = availableTools.value.map((t: any) => t.name);
            excludedTools.value = excludedTools.value.filter(name => currentToolNames.includes(name));
        } catch (e: any) {
            console.error('Error fetching MCP tools:', e);
            toolsError.value = e.message;
            // Don't wipe availableTools.value on network error, so the previously cached tools stay visible (greyed out)
        } finally {
            isFetchingTools.value = false;
        }
    }

    /** Toggle a single tool in/out of the exclusion list. As a convenience, if this
     *  causes *all* of a server's tools to be excluded the server is auto-disabled;
     *  re-including a tool re-enables the server. */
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

    /** Enable/disable a server. Enabling it also un-excludes that server's tools so
     *  they become active again. */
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

    /** Resolve the owning MCP server name for a tool call, checking discovered tools
     *  first and falling back to safe-prefix matching if tools haven't been fetched yet. */
    function getToolServerName(toolName: string): string | undefined {
        if (!toolName) return undefined;
        const found = availableTools.value.find(t => t.name === toolName);
        if (found?.serverName) return found.serverName;
        if (toolServerMap.value[toolName]) return toolServerMap.value[toolName];

        const lower = toolName.toLowerCase();
        for (const s of servers.value) {
            const safePrefix = `${s.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase()}_`;
            if (lower.startsWith(safePrefix)) {
                return s.name;
            }
        }
        return undefined;
    }

    /** Resolve icon URL/dataURL for a tool from its owning MCP server. */
    function resolveToolIcon(toolName: string): string | undefined {
        const serverName = getToolServerName(toolName);
        if (!serverName) return undefined;
        return servers.value.find(s => s.name === serverName)?.icon;
    }

    /** Flush active MCP config (including env-derived relay defaults) to localStorage before export. */
    function syncToLocalStorage() {
        localStorage.setItem(LS_MCP_SERVERS, JSON.stringify(servers.value));
        localStorage.setItem(LS_MCP_PROXY_URL, customProxyUrl.value);
        localStorage.setItem(LS_MCP_API_KEY, customApiKey.value);
        localStorage.setItem('gemini_mcp_excluded_tools', JSON.stringify(excludedTools.value));
    }

    /** Re-read all MCP server, relay, and tool-exclusion settings from localStorage. */
    function reloadFromLocalStorage() {
        try {
            const raw = localStorage.getItem(LS_MCP_SERVERS);
            const parsed = raw ? JSON.parse(raw) : [];
            servers.value = Array.isArray(parsed) ? parsed : [];
        } catch {
            servers.value = [];
        }

        const savedProxy = localStorage.getItem(LS_MCP_PROXY_URL);
        customProxyUrl.value = savedProxy !== null ? savedProxy : defaultRelayUrl;

        const savedKey = localStorage.getItem(LS_MCP_API_KEY);
        customApiKey.value = customProxyUrl.value === defaultRelayUrl
            ? (savedKey && savedKey.trim() ? savedKey : defaultApiKey)
            : (savedKey || '');

        try {
            const rawExcluded = localStorage.getItem('gemini_mcp_excluded_tools');
            const parsedExcluded = rawExcluded ? JSON.parse(rawExcluded) : [];
            excludedTools.value = Array.isArray(parsedExcluded) ? parsedExcluded : [];
        } catch {
            excludedTools.value = [];
        }

        availableTools.value = [];
        toolsError.value = '';
        try {
            const parsedMap = JSON.parse(localStorage.getItem(LS_MCP_TOOL_SERVERS) || '{}');
            toolServerMap.value = parsedMap && typeof parsedMap === 'object' ? parsedMap : {};
        } catch {
            toolServerMap.value = {};
        }

        if (servers.value.length > 0) {
            fetchTools().catch(() => {});
        }
    }

    // Initial tool discovery on startup if any servers are configured
    if (servers.value.length > 0) {
        fetchTools();
    }

    return {
        servers,
        customProxyUrl,
        customApiKey,
        relayUrl,
        relayApiKey,
        setRelayConfig,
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
        toggleServer,
        resolveToolIcon,
        syncToLocalStorage,
        reloadFromLocalStorage
    };
});
