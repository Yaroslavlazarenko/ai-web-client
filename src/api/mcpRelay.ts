// src/api/mcpRelay.ts
//
// Transport helper for explicit MCP Relay cancellation (triggered ONLY on user Stop,
// never on transient network disconnects so background tool loops survive reconnects).

/**
 * Send an explicit cancellation request (`POST /v1/mcp/cancel`) to the MCP Relay
 * so any in-flight tool execution or upstream stream for `requestId` stops immediately.
 */
export function cancelMcpRelayRequest(
    relayBaseUrl: string,
    requestId: string,
    relayApiKey?: string
): void {
    const cleanUrl = (relayBaseUrl || '').trim().replace(/\/(v1beta|v1)$/, '').replace(/\/+$/, '');
    const id = (requestId || '').trim();
    if (!cleanUrl || !id) return;

    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Request-Id': id,
    };
    const key = (relayApiKey || '').trim();
    if (key) {
        headers['x-mcp-api-key'] = key;
        headers['x-relay-api-key'] = key;
        headers['X-API-Key'] = key;
        headers['Authorization'] = `Bearer ${key}`;
    }

    fetch(`${cleanUrl}/v1/mcp/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ request_id: id, task_id: id }),
        keepalive: true,
    }).catch((err) => {
        console.warn('[MCP Relay] Explicit cancel request failed:', err);
    });
}
