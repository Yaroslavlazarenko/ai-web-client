// src/utils/toolSanitizer.ts
/**
 * Utility to close pending or orphaned tool calls (functionCall / executableCode).
 *
 * When a generation is aborted by the user (Stop button) or cut short by a network drop,
 * the model message may contain `functionCall` parts without matching `functionResponse` parts.
 *
 * If left unclosed, the next user turn will cause the API (Gemini, Claude, OpenAI) to reject
 * the request with a 400 error (e.g. "every functionCall must have a matching functionResponse").
 *
 * This helper injects synthetic response parts marked as aborted/interrupted and updates the UI
 * details blocks so tool calls never remain in an unfinished, schema-breaking state.
 */

export interface SanitizeOptions {
    reason?: string;
    updateThought?: boolean;
}

/** Marker string placed in redacted tool-call argument values and tool responses. */
export const REMOVED_TOOL_CONTENT_MARKER = '[Removed by the user]';

/**
 * Replace every value in a tool payload object with `REMOVED_TOOL_CONTENT_MARKER`
 * while preserving top-level key names so the model still knows which arguments/fields were used.
 */
export function redactPayloadPreservingKeys(value: any): any {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    const out: Record<string, string> = {};
                    for (const key of Object.keys(parsed)) {
                        out[key] = REMOVED_TOOL_CONTENT_MARKER;
                    }
                    return JSON.stringify(out, null, 2);
                }
            } catch {
                // Not valid JSON — fall through to marker string
            }
        }
        return REMOVED_TOOL_CONTENT_MARKER;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const out: Record<string, string> = {};
        for (const key of Object.keys(value)) {
            out[key] = REMOVED_TOOL_CONTENT_MARKER;
        }
        return out;
    }
    return REMOVED_TOOL_CONTENT_MARKER;
}

/** True when a tool argument/response payload has already been redacted by `redactPayloadPreservingKeys`. */
export function isPayloadRedacted(value: any): boolean {
    if (value === REMOVED_TOOL_CONTENT_MARKER) return true;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed === REMOVED_TOOL_CONTENT_MARKER) return true;
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    const vals = Object.values(parsed);
                    return vals.length > 0 && vals.every(v => v === REMOVED_TOOL_CONTENT_MARKER);
                }
            } catch {
                return false;
            }
        }
        return false;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const vals = Object.values(value);
        return vals.length > 0 && vals.every(v => v === REMOVED_TOOL_CONTENT_MARKER);
    }
    return false;
}

function findOrphanedToolCalls(rawParts?: any[]): {
    orphanedCalls: Array<{ name: string; id?: string }>;
    hasPendingCode: boolean;
} {
    if (!rawParts || !Array.isArray(rawParts) || rawParts.length === 0) {
        return { orphanedCalls: [], hasPendingCode: false };
    }

    // 1. Collect all functionCalls
    const calls: Array<{ name: string; id?: string; index: number }> = [];
    for (let i = 0; i < rawParts.length; i++) {
        const p = rawParts[i];
        if (p && typeof p === 'object' && 'functionCall' in p && p.functionCall?.name) {
            calls.push({
                name: p.functionCall.name,
                id: p.functionCall.id,
                index: i
            });
        }
    }

    // 2. Map existing functionResponses
    const responsesByCallId = new Set<string>();
    const responsesByNameCount = new Map<string, number>();

    for (const p of rawParts) {
        if (p && typeof p === 'object' && 'functionResponse' in p && p.functionResponse?.name) {
            if (p.functionResponse.id) {
                responsesByCallId.add(p.functionResponse.id);
            }
            const count = responsesByNameCount.get(p.functionResponse.name) || 0;
            responsesByNameCount.set(p.functionResponse.name, count + 1);
        }
    }

    // 3. Find orphaned functionCalls
    const callsSeenByName = new Map<string, number>();
    const orphanedCalls: Array<{ name: string; id?: string }> = [];

    for (const call of calls) {
        if (call.id) {
            if (!responsesByCallId.has(call.id)) {
                orphanedCalls.push(call);
            }
        } else {
            const seen = (callsSeenByName.get(call.name) || 0) + 1;
            callsSeenByName.set(call.name, seen);
            const totalResponses = responsesByNameCount.get(call.name) || 0;
            if (seen > totalResponses) {
                orphanedCalls.push(call);
            }
        }
    }

    const hasCode = rawParts.some(p => p && typeof p === 'object' && 'executableCode' in p);
    const hasCodeResult = rawParts.some(p => p && typeof p === 'object' && 'codeExecutionResult' in p);
    return {
        orphanedCalls,
        hasPendingCode: hasCode && !hasCodeResult
    };
}

/**
 * Returns true if any tool call (`functionCall` or `executableCode`) in `rawParts`
 * has not yet received its matching result part.
 */
export function hasPendingToolCalls(rawParts?: any[]): boolean {
    const { orphanedCalls, hasPendingCode } = findOrphanedToolCalls(rawParts);
    return orphanedCalls.length > 0 || hasPendingCode;
}

export function closeOrphanedToolCalls(
    msg: {
        rawParts?: any[];
        thought?: string;
        thoughtHtml?: string;
    },
    options: SanitizeOptions = {}
): boolean {
    if (!msg.rawParts || !Array.isArray(msg.rawParts) || msg.rawParts.length === 0) {
        return false;
    }

    const reason = options.reason || 'Запит або з’єднання було перервано під час виконання інструменту';
    const updateThought = options.updateThought !== false;

    const { orphanedCalls, hasPendingCode } = findOrphanedToolCalls(msg.rawParts);
    if (orphanedCalls.length === 0 && !hasPendingCode) {
        return false;
    }

    // Inject synthetic functionResponse for each orphaned functionCall
    for (const call of orphanedCalls) {
        const respPart: any = {
            functionResponse: {
                name: call.name,
                response: {
                    error: reason,
                    aborted: true,
                    status: 'interrupted'
                }
            }
        };
        if (call.id) {
            respPart.functionResponse.id = call.id;
        }
        msg.rawParts.push(respPart);
    }

    if (hasPendingCode) {
        msg.rawParts.push({
            codeExecutionResult: {
                outcome: 'OUTCOME_DEADLINE_EXCEEDED',
                output: reason
            }
        });
    }

    // Update thought markdown if requested
    if (orphanedCalls.length > 0 && updateThought && typeof msg.thought === 'string' && msg.thought.includes('class="tool-call"')) {
        let updatedThought = msg.thought;
        for (const call of orphanedCalls) {
            const errorBlock = [
                '',
                `<details class="tool-completed" data-tool="${call.name}">`,
                '  <summary>',
                '    <div class="tool-summary-left">',
                '      <span class="tool-check" style="background:#ef4444;border-color:#ef4444;color:#fff;">✕</span>',
                `      <span><b>${call.name}</b> (перервано користувачем / розрив зв'язку)</span>`,
                '    </div>',
                '    <span class="tool-chevron"></span>',
                '  </summary>',
                '  <div class="tool-content">',
                '',
                '```json',
                JSON.stringify({ status: 'aborted', message: reason }, null, 2),
                '```',
                '',
                '  </div>',
                '</details>',
                ''
            ].join('\n');

            updatedThought += errorBlock;
        }
        msg.thought = updatedThought;
    }

    return true;
}
