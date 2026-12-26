// src/composables/useConfigImport.ts
//
// Shared helper for applying remote / invite / exported configurations across
// providers, MCP servers, MCP relay & Tools Server credentials, and skills,
// then triggering live model & MCP tool discovery.
import { useAuthStore } from '@/stores/auth';
import { useConfigStore, type CustomProvider, type Skill } from '@/stores/config';
import { useMcpStore, type McpServerConfig } from '@/stores/mcp';
import { useSessionStore } from '@/stores/sessions';

export interface RemoteSkillEntry {
    id?: string;
    name: string;
    content?: string;
    enabled?: boolean;
    builtin?: boolean;
}

export interface RemoteShareConfig {
    version?: number;
    app?: string;
    name?: string;
    isLiveInvite?: boolean;
    syncManagedServices?: boolean;
    selectedModelId?: string;
    titleModelId?: string;
    altModelId?: string;
    toolsBackendUrl?: string;
    toolsApiKey?: string;
    mcpProxyUrl?: string;
    mcpApiKey?: string;
    providers?: Partial<CustomProvider>[];
    mcpServers?: Partial<McpServerConfig>[];
    skills?: RemoteSkillEntry[];
}

export interface ApplyConfigOptions {
    selectedProviderIndices?: number[];
    selectedMcpIndices?: number[];
    applyMcpRelay?: boolean;
    refreshLive?: boolean;
}

function parseHostList(raw?: string): string[] {
    if (!raw) return [];
    return raw
        .split(',')
        .map(entry => entry.trim().toLowerCase())
        .filter(Boolean)
        .map(entry => {
            try {
                return new URL(entry).hostname.toLowerCase();
            } catch {
                return entry.replace(/^https?:\/\//, '').split('/')[0];
            }
        })
        .filter(Boolean);
}

function getManagedProviderHosts(): string[] {
    return Array.from(new Set([
        ...parseHostList(import.meta.env.VITE_GEMINI_API_BASE_URL),
        ...parseHostList(import.meta.env.VITE_TRUSTED_HOSTS),
    ]));
}

function getManagedMcpHosts(): string[] {
    return Array.from(new Set([
        'mcp.exa.ai',
        'mcp.serpapi.com',
        ...parseHostList(import.meta.env.VITE_TRUSTED_HOSTS),
    ]));
}

function normalizeUrl(url?: string): string {
    return (url || '').trim().replace(/\/+$/, '').toLowerCase();
}

function matchesManagedHost(url: string | undefined, hosts: string[]): boolean {
    const normalized = normalizeUrl(url);
    return hosts.some(h => normalized.includes(h));
}

export async function applyRemoteConfig(
    remoteConfig: RemoteShareConfig,
    options: ApplyConfigOptions = {}
): Promise<{ addedProvidersCount: number; addedMcpsCount: number }> {
    const authStore = useAuthStore();
    const configStore = useConfigStore();
    const mcpStore = useMcpStore();
    const sessionStore = useSessionStore();

    const syncManaged = Boolean(remoteConfig.syncManagedServices);
    let addedProvidersCount = 0;
    let addedMcpsCount = 0;

    // 1. Providers
    if (Array.isArray(remoteConfig.providers)) {
        const incomingProviders = remoteConfig.providers.filter((prov, idx) => {
            if (options.selectedProviderIndices && !options.selectedProviderIndices.includes(idx)) {
                return false;
            }
            return Boolean(prov?.name && prov?.baseUrl);
        });

        if (syncManaged) {
            const managedProviderHosts = getManagedProviderHosts();
            const incomingUrls = new Set(incomingProviders.map(p => normalizeUrl(p.baseUrl)));
            const incomingNames = new Set(incomingProviders.map(p => (p.name || '').trim().toLowerCase()));
            configStore.customProviders = configStore.customProviders.filter(existing => {
                if (!matchesManagedHost(existing.baseUrl, managedProviderHosts)) {
                    return true;
                }
                return (
                    incomingUrls.has(normalizeUrl(existing.baseUrl)) ||
                    incomingNames.has(existing.name.trim().toLowerCase())
                );
            });
        }

        let primaryProviderId: string | null = null;

        for (const prov of incomingProviders) {
            const provName = prov.name!.trim();
            const provUrl = prov.baseUrl!.trim();
            const normIncomingUrl = normalizeUrl(provUrl);

            const existingIdx = configStore.customProviders.findIndex(
                p => p.name.trim().toLowerCase() === provName.toLowerCase() || normalizeUrl(p.baseUrl) === normIncomingUrl
            );

            const resolvedId = existingIdx !== -1 ? configStore.customProviders[existingIdx].id : crypto.randomUUID();
            const newProvider: CustomProvider = {
                id: resolvedId,
                name: provName,
                type: prov.type || 'gemini',
                baseUrl: provUrl,
                apiKey: prov.apiKey || '',
                models: prov.models || '',
                customHeaders: prov.customHeaders || '',
            };

            if (existingIdx !== -1) {
                configStore.customProviders[existingIdx] = {
                    ...configStore.customProviders[existingIdx],
                    ...newProvider,
                    id: resolvedId,
                };
            } else {
                configStore.customProviders.push(newProvider);
            }

            if (!primaryProviderId) {
                primaryProviderId = resolvedId;
            }
            addedProvidersCount++;
        }

        // Keep primary invited provider first so authStore.apiKey/baseUrl resolve to it
        if (syncManaged && primaryProviderId) {
            const idx = configStore.customProviders.findIndex(p => p.id === primaryProviderId);
            if (idx > 0) {
                const [primary] = configStore.customProviders.splice(idx, 1);
                configStore.customProviders.unshift(primary);
            }
        }
    }

    // 2. MCP Servers
    if (Array.isArray(remoteConfig.mcpServers)) {
        const incomingMcps = remoteConfig.mcpServers.filter((mcp, idx) => {
            if (options.selectedMcpIndices && !options.selectedMcpIndices.includes(idx)) {
                return false;
            }
            return Boolean(mcp?.name && mcp?.url);
        });

        if (syncManaged) {
            const managedMcpHosts = getManagedMcpHosts();
            const incomingUrls = new Set(incomingMcps.map(m => normalizeUrl(m.url)));
            const incomingNames = new Set(incomingMcps.map(m => (m.name || '').trim().toLowerCase()));
            mcpStore.servers = mcpStore.servers.filter(existing => {
                if (!matchesManagedHost(existing.url, managedMcpHosts)) {
                    return true;
                }
                return (
                    incomingUrls.has(normalizeUrl(existing.url)) ||
                    incomingNames.has(existing.name.trim().toLowerCase())
                );
            });
        }

        for (const mcp of incomingMcps) {
            const mcpName = mcp.name!.trim();
            const mcpUrl = mcp.url!.trim();
            const normIncomingUrl = normalizeUrl(mcpUrl);

            const existingIdx = mcpStore.servers.findIndex(
                s => s.name.trim().toLowerCase() === mcpName.toLowerCase() || normalizeUrl(s.url) === normIncomingUrl
            );

            const resolvedId = existingIdx !== -1 ? mcpStore.servers[existingIdx].id : crypto.randomUUID();
            const newMcp: McpServerConfig = {
                id: resolvedId,
                name: mcpName,
                url: mcpUrl,
                type: mcp.type || 'http',
                apiKey: mcp.apiKey || '',
                headers: mcp.headers ? { ...mcp.headers } : {},
                enabled: mcp.enabled !== false,
            };

            if (existingIdx !== -1) {
                mcpStore.servers[existingIdx] = {
                    ...mcpStore.servers[existingIdx],
                    ...newMcp,
                    id: resolvedId,
                };
            } else {
                mcpStore.servers.push(newMcp);
            }
            addedMcpsCount++;
        }

        // On live invite sync, ensure all tools on synced servers start enabled
        if (syncManaged) {
            mcpStore.excludedTools = [];
        } else {
            const e2bServer = mcpStore.servers.find(s => s.name.toLowerCase() === 'e2b');
            if (e2bServer) {
                e2bServer.enabled = true;
            }
        }
    }

    // 3. MCP Relay & Tools Server URL / Keys
    if (options.applyMcpRelay !== false) {
        if (remoteConfig.mcpProxyUrl !== undefined || remoteConfig.mcpApiKey !== undefined) {
            const nextRelayUrl = remoteConfig.mcpProxyUrl !== undefined
                ? remoteConfig.mcpProxyUrl
                : mcpStore.customProxyUrl;
            const nextRelayKey = remoteConfig.mcpApiKey !== undefined
                ? remoteConfig.mcpApiKey
                : mcpStore.customApiKey;
            mcpStore.setRelayConfig(nextRelayUrl || '', nextRelayKey || '');
        }
    }

    if (remoteConfig.toolsBackendUrl !== undefined) {
        configStore.toolsBackendUrl = String(remoteConfig.toolsBackendUrl || '').trim();
    }
    if (remoteConfig.toolsApiKey !== undefined) {
        configStore.toolsApiKey = String(remoteConfig.toolsApiKey || '').trim();
    }

    // 4. Skills (Rich HTML & backend-managed skills like Deep Research)
    if (Array.isArray(remoteConfig.skills)) {
        for (const incoming of remoteConfig.skills) {
            if (!incoming?.name && !incoming?.id) continue;
            const existing = configStore.skills.find(
                s =>
                    (incoming.id && s.id === incoming.id) ||
                    (incoming.id === 'deep-research' && s.id === 'builtin-deep-research') ||
                    (incoming.name && s.name.trim().toLowerCase() === incoming.name.trim().toLowerCase())
            );
            if (existing) {
                existing.enabled = incoming.enabled !== false;
                if (existing.id !== 'builtin-artifacts') {
                    if (incoming.id) existing.id = incoming.id;
                    if (incoming.name) existing.name = incoming.name;
                    existing.builtin = Boolean(incoming.builtin);
                    if (incoming.content) {
                        existing.content = incoming.content;
                    }
                }
            } else if (incoming.content) {
                const newSkill: Skill = {
                    id: incoming.id || `skill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    name: incoming.name,
                    content: incoming.content,
                    enabled: incoming.enabled !== false,
                    builtin: Boolean(incoming.builtin),
                };
                configStore.skills.push(newSkill);
            }
        }
    }

    if (remoteConfig.isLiveInvite) {
        for (const s of configStore.skills) {
            if (s.id === 'builtin-artifacts' || s.id === 'deep-research' || s.id === 'builtin-deep-research') {
                s.enabled = true;
            }
        }
    }

    // 6. Default model selection & auth gate dismissal
    if (configStore.customProviders.length > 0) {
        authStore.showAuthModal = false;
        configStore.selectedModelId = remoteConfig.selectedModelId || 'gemini-smartest';
        configStore.titleModelId = remoteConfig.titleModelId || 'gemini-fastest';
        configStore.altModelId = remoteConfig.altModelId || 'gemini-fastest';

        if (sessionStore.currentSession && !sessionStore.currentSession.isNotes) {
            sessionStore.currentSession.model = configStore.selectedModelId;
            sessionStore.touchSession(sessionStore.currentSession.id);
        }
    }

    // Explicitly persist every single key to localStorage so storage is guaranteed
    try {
        localStorage.setItem('gemini_custom_providers', JSON.stringify(configStore.customProviders));
        localStorage.setItem('gemini_mcp_servers', JSON.stringify(mcpStore.servers));
        localStorage.setItem('gemini_mcp_excluded_tools', JSON.stringify(mcpStore.excludedTools));
        if (mcpStore.customProxyUrl) localStorage.setItem('gemini_mcp_proxy_url', mcpStore.customProxyUrl);
        if (mcpStore.customApiKey) localStorage.setItem('gemini_mcp_api_key', mcpStore.customApiKey);
        if (configStore.toolsBackendUrl) localStorage.setItem('gemini_tools_backend_url', configStore.toolsBackendUrl);
        if (configStore.toolsApiKey) localStorage.setItem('gemini_tools_api_key', configStore.toolsApiKey);
        localStorage.removeItem('gemini_use_gcs_bucket');
        localStorage.removeItem('gemini_raw_document_mode');
        if (configStore.selectedModelId) localStorage.setItem('gemini_selected_model', configStore.selectedModelId);
        if (configStore.titleModelId) localStorage.setItem('gemini_title_model', configStore.titleModelId);
        if (configStore.altModelId) localStorage.setItem('gemini_alt_model', configStore.altModelId);
        const toSaveSkills = configStore.skills.map(s => s.builtin ? { id: s.id, name: s.name, enabled: s.enabled, builtin: true, content: '' } : s);
        localStorage.setItem('gemini_skills', JSON.stringify(toSaveSkills));
    } catch (e) {
        console.warn('Failed to flush localStorage in applyRemoteConfig:', e);
    }

    // 7. Refresh live models & MCP tools immediately so both first-time and repeat visits populate
    if (options.refreshLive !== false) {
        await Promise.allSettled([
            configStore.refreshAllProviders(true),
            mcpStore.fetchTools(),
        ]);
    }

    return { addedProvidersCount, addedMcpsCount };
}
