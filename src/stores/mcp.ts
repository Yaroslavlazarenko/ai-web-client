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
import { useUIStore } from './ui';
import {
    isValidIconSource,
    pickMcpIcon,
    sanitizeMcpIcons,
    compactMcpIconsForStorage,
    type McpIconEntry
} from '../utils/iconUtils';

/** One configured MCP server. `name` is the stable internal config key sent in
 *  `X-MCP-Servers`. `customName` is `true` when the user explicitly chose a name,
 *  `false` when it should display the auto-fetched MCP `serverInfo` name/title,
 *  and `undefined` for legacy entries saved before auto-naming (treated as custom).
 *  `type` defaults to 'http'; `headers` are optional per-server auth/config headers
 *  forwarded to the backend. `icon` is a local data URL or image URL for UI display
 *  (never forwarded in `x-mcp-*` headers). */
export interface McpServerConfig {
    id: string;
    name: string;
    customName?: boolean;
    url: string;
    type: string;
    apiKey?: string;
    headers: Record<string, string>;
    enabled: boolean;
    icon?: string;
}

/** Auto-discovered MCP `serverInfo` metadata cached per config key. */
export interface McpServerMeta {
    name?: string;
    title?: string;
    version?: string;
}

/** Extract a human-friendly hostname from an MCP server URL for display fallbacks. */
export function getHostnameFromUrl(url: string): string | undefined {
    if (!url) return undefined;
    try {
        const host = new URL(url.trim()).hostname.replace(/^www\./i, '');
        return host || undefined;
    } catch {
        return undefined;
    }
}

/** Generate a safe, collision-free `X-MCP-Servers` config key derived from a URL. */
export function deriveServerKeyFromUrl(url: string, existingNames: Iterable<string> = []): string {
    const rawHost = getHostnameFromUrl(url) || url.trim().replace(/^https?:\/\//i, '').split('/')[0] || '';
    const stem = rawHost
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .toLowerCase() || 'mcp_server';

    const taken = new Set(Array.from(existingNames));
    if (!taken.has(stem)) return stem;
    let suffix = 2;
    while (taken.has(`${stem}_${suffix}`)) suffix++;
    return `${stem}_${suffix}`;
}

const LS_MCP_SERVERS = 'gemini_mcp_servers';
const LS_MCP_PROXY_URL = 'gemini_mcp_proxy_url';
const LS_MCP_API_KEY = 'gemini_mcp_api_key';
const LS_MCP_TOOL_SERVERS = 'gemini_mcp_tool_servers';
const LS_MCP_ICONS = 'gemini_mcp_icons';
const LS_MCP_SERVER_META = 'gemini_mcp_server_meta';
const MAX_CACHED_ICONS_JSON_CHARS = 96 * 1024;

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

    // State related to discovered tools, MCP-provided icons, and serverInfo metadata
    const ui = useUIStore();
    const availableTools = ref<any[]>([]);
    const excludedTools = ref<string[]>(JSON.parse(localStorage.getItem('gemini_mcp_excluded_tools') || '[]'));
    const toolServerMap = ref<Record<string, string>>({});
    const discoveredServerIcons = ref<Record<string, McpIconEntry[]>>({});
    const discoveredServerMeta = ref<Record<string, McpServerMeta>>({});
    const toolIconsMap = ref<Record<string, McpIconEntry[]>>({});

    function loadCachedMapsFromStorage() {
        try {
            const parsedMap = JSON.parse(localStorage.getItem(LS_MCP_TOOL_SERVERS) || '{}');
            toolServerMap.value = parsedMap && typeof parsedMap === 'object' ? parsedMap : {};
        } catch {
            toolServerMap.value = {};
        }
        try {
            const parsedMeta = JSON.parse(localStorage.getItem(LS_MCP_SERVER_META) || '{}');
            const nextMeta: Record<string, McpServerMeta> = {};
            if (parsedMeta && typeof parsedMeta === 'object') {
                for (const [k, v] of Object.entries<any>(parsedMeta)) {
                    if (!v || typeof v !== 'object') continue;
                    const entry: McpServerMeta = {};
                    if (typeof v.name === 'string' && v.name.trim()) entry.name = v.name.trim();
                    if (typeof v.title === 'string' && v.title.trim()) entry.title = v.title.trim();
                    if (typeof v.version === 'string' && v.version.trim()) entry.version = v.version.trim();
                    if (entry.name || entry.title || entry.version) {
                        nextMeta[k] = entry;
                    }
                }
            }
            discoveredServerMeta.value = nextMeta;
        } catch {
            discoveredServerMeta.value = {};
        }
        try {
            const parsedIcons = JSON.parse(localStorage.getItem(LS_MCP_ICONS) || '{}');
            if (parsedIcons && typeof parsedIcons === 'object') {
                const nextServerIcons: Record<string, McpIconEntry[]> = {};
                if (parsedIcons.servers && typeof parsedIcons.servers === 'object') {
                    for (const [k, v] of Object.entries(parsedIcons.servers)) {
                        const clean = sanitizeMcpIcons(v);
                        if (clean.length > 0) nextServerIcons[k] = clean;
                    }
                }
                const nextToolIcons: Record<string, McpIconEntry[]> = {};
                if (parsedIcons.tools && typeof parsedIcons.tools === 'object') {
                    for (const [k, v] of Object.entries(parsedIcons.tools)) {
                        const clean = sanitizeMcpIcons(v);
                        if (clean.length > 0) nextToolIcons[k] = clean;
                    }
                }
                discoveredServerIcons.value = nextServerIcons;
                toolIconsMap.value = nextToolIcons;
            }
        } catch {
            discoveredServerIcons.value = {};
            toolIconsMap.value = {};
        }
    }
    loadCachedMapsFromStorage();

    function persistIconsCache(serverIcons: Record<string, McpIconEntry[]>, toolIcons: Record<string, McpIconEntry[]>) {
        const compactServers: Record<string, McpIconEntry[]> = {};
        for (const [srvName, icons] of Object.entries(serverIcons)) {
            const compacted = compactMcpIconsForStorage(icons);
            if (compacted.length > 0) compactServers[srvName] = compacted;
        }
        const compactTools: Record<string, McpIconEntry[]> = {};
        for (const [toolName, icons] of Object.entries(toolIcons)) {
            const compacted = compactMcpIconsForStorage(icons);
            if (compacted.length > 0) compactTools[toolName] = compacted;
        }
        try {
            let serialized = JSON.stringify({ servers: compactServers, tools: compactTools });
            if (serialized.length > MAX_CACHED_ICONS_JSON_CHARS) {
                // If total still exceeds budget, keep server-level icons (few entries) and drop per-tool cache
                serialized = JSON.stringify({ servers: compactServers, tools: {} });
            }
            if (serialized.length <= MAX_CACHED_ICONS_JSON_CHARS) {
                localStorage.setItem(LS_MCP_ICONS, serialized);
            }
        } catch {
            // Ignore QuotaExceededError so tool discovery never fails
        }
    }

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
            const nextServerIcons: Record<string, McpIconEntry[]> = {};
            const nextServerMeta: Record<string, McpServerMeta> = { ...discoveredServerMeta.value };
            const nextToolIcons: Record<string, McpIconEntry[]> = {};

            if (data.servers && typeof data.servers === 'object') {
                for (const [srvName, srvMeta] of Object.entries<any>(data.servers)) {
                    const cleanSrvIcons = sanitizeMcpIcons(srvMeta?.icons);
                    if (cleanSrvIcons.length > 0) {
                        nextServerIcons[srvName] = cleanSrvIcons;
                    }
                    const info: McpServerMeta = {};
                    if (typeof srvMeta?.name === 'string' && srvMeta.name.trim()) info.name = srvMeta.name.trim();
                    if (typeof srvMeta?.title === 'string' && srvMeta.title.trim()) info.title = srvMeta.title.trim();
                    if (typeof srvMeta?.version === 'string' && srvMeta.version.trim()) info.version = srvMeta.version.trim();
                    if (info.name || info.title || info.version) {
                        nextServerMeta[srvName] = info;
                    }
                }
            }

            // Prune metadata for servers that no longer exist
            const activeKeys = new Set(servers.value.map(s => s.name));
            for (const key of Object.keys(nextServerMeta)) {
                if (!activeKeys.has(key)) delete nextServerMeta[key];
            }

            for (const t of availableTools.value) {
                if (t?.name && t?.serverName) {
                    nextMap[t.name] = t.serverName;
                    if (!nextServerIcons[t.serverName]) {
                        const fallbackSrvIcons = sanitizeMcpIcons(t.serverIcons);
                        if (fallbackSrvIcons.length > 0) {
                            nextServerIcons[t.serverName] = fallbackSrvIcons;
                        }
                    }
                    const cleanToolIcons = sanitizeMcpIcons(t.icons);
                    if (cleanToolIcons.length > 0) {
                        nextToolIcons[t.name] = cleanToolIcons;
                    }
                }
            }
            toolServerMap.value = nextMap;
            discoveredServerIcons.value = nextServerIcons;
            discoveredServerMeta.value = nextServerMeta;
            toolIconsMap.value = nextToolIcons;
            try {
                localStorage.setItem(LS_MCP_TOOL_SERVERS, JSON.stringify(nextMap));
            } catch {}
            try {
                localStorage.setItem(LS_MCP_SERVER_META, JSON.stringify(nextServerMeta));
            } catch {}
            persistIconsCache(nextServerIcons, nextToolIcons);
            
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
        const trimmedName = (server.name || '').trim();
        const isCustom = server.customName !== undefined ? server.customName : Boolean(trimmedName);
        const configKey = trimmedName || deriveServerKeyFromUrl(server.url, servers.value.map(s => s.name));
        servers.value.push({
            ...server,
            name: configKey,
            customName: isCustom,
            id: crypto.randomUUID()
        });
        fetchTools();
    }

    function removeServer(id: string) {
        const removed = servers.value.find(s => s.id === id);
        servers.value = servers.value.filter(s => s.id !== id);
        if (removed && !servers.value.some(s => s.name === removed.name)) {
            const nextMeta = { ...discoveredServerMeta.value };
            delete nextMeta[removed.name];
            discoveredServerMeta.value = nextMeta;
            try {
                localStorage.setItem(LS_MCP_SERVER_META, JSON.stringify(nextMeta));
            } catch {}
        }
        fetchTools();
    }

    function updateServer(id: string, updates: Partial<Omit<McpServerConfig, 'id'>>) {
        const index = servers.value.findIndex(s => s.id === id);
        if (index !== -1) {
            const current = servers.value[index];
            const nextName = updates.name !== undefined ? updates.name.trim() : current.name;
            const resolvedName = nextName || current.name;
            servers.value[index] = { ...current, ...updates, name: resolvedName };
        }
        fetchTools();
    }

    /** Return the auto-discovered name (`serverInfo.title` or `serverInfo.name`) for a server key. */
    function getDiscoveredServerName(serverKey: string): string | undefined {
        const meta = discoveredServerMeta.value[serverKey];
        if (!meta) return undefined;
        return meta.title?.trim() || meta.name?.trim() || undefined;
    }

    /** Resolve the display name for an MCP server.
     *  Priority: user's custom name (or legacy saved name) > MCP `serverInfo.title`
     *  > MCP `serverInfo.name` > hostname from URL > internal config key. */
    function resolveServerDisplayName(serverOrKey: McpServerConfig | string): string {
        const server = typeof serverOrKey === 'string'
            ? servers.value.find(s => s.name === serverOrKey)
            : serverOrKey;
        const key = typeof serverOrKey === 'string' ? serverOrKey : serverOrKey.name;

        if (server && server.customName !== false && server.name?.trim()) {
            return server.name.trim();
        }
        const discovered = getDiscoveredServerName(key);
        if (discovered) return discovered;
        if (server?.url) {
            const host = getHostnameFromUrl(server.url);
            if (host) return host;
        }
        return key;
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

    /** Resolve icon URL/dataURL for an MCP server.
     *  Priority: local custom `server.icon` > MCP `serverInfo.icons` (theme-aware). */
    function resolveServerIcon(serverName: string): string | undefined {
        if (!serverName) return undefined;
        const localIcon = servers.value.find(s => s.name === serverName)?.icon;
        if (localIcon && isValidIconSource(localIcon)) {
            return localIcon.trim();
        }
        return pickMcpIcon(discoveredServerIcons.value[serverName], ui.isDark);
    }

    /** Resolve icon URL/dataURL for a tool.
     *  Priority: local custom `server.icon` > tool MCP `icons` > server MCP `serverInfo.icons`. */
    function resolveToolIcon(toolName: string): string | undefined {
        const serverName = getToolServerName(toolName);
        if (serverName) {
            const localIcon = servers.value.find(s => s.name === serverName)?.icon;
            if (localIcon && isValidIconSource(localIcon)) {
                return localIcon.trim();
            }
        }

        const liveTool = availableTools.value.find(t => t.name === toolName);
        const liveToolIcon = pickMcpIcon(sanitizeMcpIcons(liveTool?.icons), ui.isDark);
        if (liveToolIcon) return liveToolIcon;

        const cachedToolIcon = pickMcpIcon(toolIconsMap.value[toolName], ui.isDark);
        if (cachedToolIcon) return cachedToolIcon;

        const liveServerIcon = pickMcpIcon(sanitizeMcpIcons(liveTool?.serverIcons), ui.isDark);
        if (liveServerIcon) return liveServerIcon;

        if (serverName) {
            return pickMcpIcon(discoveredServerIcons.value[serverName], ui.isDark);
        }
        return undefined;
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
        loadCachedMapsFromStorage();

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
        discoveredServerIcons,
        discoveredServerMeta,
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
        getDiscoveredServerName,
        resolveServerDisplayName,
        resolveServerIcon,
        resolveToolIcon,
        syncToLocalStorage,
        reloadFromLocalStorage
    };
});
