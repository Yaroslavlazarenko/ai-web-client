// useChatShare — produce a shareable Google Drive link for the current chat.
// Ensures the chat exists as a Drive file (syncing it if needed), sets public
// reader/writer permissions, copies the `/?chat=<fileId>` link to the clipboard, and
// caches the granted role to avoid re-sharing. Drives the share buttons' loading and
// success states.
import { ref } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useSessionStore } from '../../stores/sessions';
import { useAuthStore } from '../../stores/auth';
import { shareDriveFile } from '../../utils/drive';

export function useChatShare() {
    const chat = useChatStore();
    const sessionStore = useSessionStore();
    const auth = useAuthStore();

    const isSharing = ref(false);
    const sharingRole = ref<'reader' | 'writer' | null>(null);
    const successRole = ref<'reader' | 'writer' | null>(null);
    const shareCache = ref<{ fileId: string, role: string } | null>(null);

    const showSuccessState = (role: 'reader' | 'writer') => {
        successRole.value = role;
        setTimeout(() => { successRole.value = null; }, 2000);
    };

    /**
     * Generate and copy a share link granting `role` ('reader' or 'writer'). Syncs
     * the chat to Drive first if it has no file yet. On `FILE_INACCESSIBLE` it
     * recreates the file once and retries; on auth failure it logs out of Google.
     * The clipboard write falls back to a manual `prompt()` when unavailable.
     */
    const handleGetShareLink = async (role: 'reader' | 'writer') => {
        if (!auth.googleToken) { alert('Connect Google Drive first!'); return; }
        if (!chat.currentSession || chat.messages.length === 0) {
            alert('Cannot share an empty chat.'); return;
        }

        isSharing.value = true;
        sharingRole.value = role;

        const attemptShare = async (forceNewFile = false) => {
            if (!chat.currentSession?.driveFileId || forceNewFile) {
                if (chat.currentSession?.id) chat.clearDriveFileId(chat.currentSession.id);
                await sessionStore.forceSyncToDrive(chat.currentSession!.id, { manual: true });
                if (!chat.currentSession?.driveFileId) throw new Error("Could not generate file on Google Drive.");
            }

            const fileId = chat.currentSession!.driveFileId;
            const link = `${window.location.origin}/?chat=${fileId}`;

            if (!(shareCache.value?.fileId === fileId && shareCache.value?.role === role)) {
                let token = await auth.ensureValidToken();
                try {
                    await shareDriveFile(token, fileId, role);
                } catch (err: any) {
                    if (err?.message === '401_UNAUTHORIZED') {
                        token = await auth.ensureValidToken(true);
                        await shareDriveFile(token, fileId, role);
                    } else {
                        throw err;
                    }
                }
                shareCache.value = { fileId, role };
            }

            try { await navigator.clipboard.writeText(link); }
            catch (clipErr) { prompt("Copy this link manually:", link); }

            showSuccessState(role);
        };

        try {
            await attemptShare(false);
        } catch (e: any) {
            if (e.message === 'FILE_INACCESSIBLE') {
                try { await attemptShare(true); }
                catch (retryError) { alert('Failed to recreate and share file.'); }
            } else if (e.message === '401_UNAUTHORIZED' || e.message === 'Not connected to Google Drive') {
                auth.logoutGoogle();
                alert('Your Google session has expired or is invalid. Please reconnect in settings.');
            } else {
                alert('Failed to generate link. Check console.');
            }
        } finally {
            isSharing.value = false;
            sharingRole.value = null;
        }
    };

    return {
        isSharing,
        sharingRole,
        successRole,
        handleGetShareLink
    };
}